import base64
import binascii
from io import BytesIO

import graphene
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.utils import timezone
from graphql import GraphQLError
from PIL import Image, UnidentifiedImageError

from accounts.models import DemoAccount
from catalog.models import RiderProfile
from .models import DriverApplication, DriverApplicationDocument, TaxiDriver, TaxiVehicleType

MAX_DOCUMENT_BYTES = 256 * 1024
DOCUMENT_KINDS = ("IDENTITY", "LICENSE", "VEHICLE")


def fail(message, code="BAD_USER_INPUT"):
    raise GraphQLError(message, extensions={"code": code})


def _admin(info):
    from catalog.schema import _require_admin
    return _require_admin(info)


def _document(encoded):
    if not isinstance(encoded, str) or len(encoded) > (MAX_DOCUMENT_BYTES * 4 // 3 + 8):
        fail("Cada imagen debe pesar como máximo 256 KB.")
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
        if not image_bytes or len(image_bytes) > MAX_DOCUMENT_BYTES:
            fail("Cada imagen debe pesar como máximo 256 KB.")
        with Image.open(BytesIO(image_bytes)) as image:
            if image.format not in ("JPEG", "PNG") or image.width * image.height > 16_000_000:
                fail("Usa imágenes JPG o PNG de hasta 16 megapíxeles.")
            mime_type = "image/jpeg" if image.format == "JPEG" else "image/png"
            image.verify()
    except (binascii.Error, ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError):
        fail("Una imagen no es un archivo JPG o PNG válido.")
    return image_bytes, mime_type


def _ten_years_from(value):
    try:
        return value.replace(year=value.year + 10)
    except ValueError:
        return value.replace(year=value.year + 10, day=28)


def _text(value, label, maximum, required=True):
    value = (value or "").strip()
    if len(value) > maximum or (required and not value):
        fail(f"{label} es obligatorio y admite hasta {maximum} caracteres.")
    return value


class ApplicationDocumentType(graphene.ObjectType):
    kind = graphene.String()
    mime_type = graphene.String(name="mimeType")
    data = graphene.String()

    @staticmethod
    def resolve_data(document, _info):
        return base64.b64encode(bytes(document.image)).decode("ascii")


class DriverApplicationType(graphene.ObjectType):
    id = graphene.ID()
    name = graphene.String()
    identifier = graphene.String()
    phone = graphene.String()
    service = graphene.String()
    status = graphene.String()
    vehicle_type = graphene.String(name="vehicleType")
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    taxi_vehicle_type = graphene.String(name="taxiVehicleType")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    offers_shared = graphene.Boolean(name="offersShared")
    offers_private = graphene.Boolean(name="offersPrivate")
    seats_total = graphene.Int(name="seatsTotal")
    created_at = graphene.DateTime(name="createdAt")
    reviewed_at = graphene.DateTime(name="reviewedAt")
    documents_deleted_at = graphene.DateTime(name="documentsDeletedAt")
    documents = graphene.List(ApplicationDocumentType)

    @staticmethod
    def resolve_name(application, _info):
        return application.account.name

    @staticmethod
    def resolve_identifier(application, _info):
        return application.account.identifier

    @staticmethod
    def resolve_phone(application, _info):
        return application.account.phone

    @staticmethod
    def resolve_taxi_vehicle_type(application, _info):
        return application.taxi_vehicle_type.name if application.taxi_vehicle_type else None

    @staticmethod
    def resolve_documents(application, _info):
        if application.delete_documents_after <= timezone.now():
            return []
        return application.documents.all()


class ApplicationQuery(graphene.ObjectType):
    driver_registration_test_enabled = graphene.Boolean(name="driverRegistrationTestEnabled")
    driver_applications = graphene.List(DriverApplicationType, name="driverApplications")
    driver_application = graphene.Field(DriverApplicationType, id=graphene.UUID(required=True), name="driverApplication")

    @staticmethod
    def resolve_driver_registration_test_enabled(_root, _info):
        return settings.DRIVER_REGISTRATION_TEST_MODE

    @staticmethod
    def resolve_driver_applications(_root, info):
        _admin(info)
        return DriverApplication.objects.select_related("account", "taxi_vehicle_type")[:100]

    @staticmethod
    def resolve_driver_application(_root, info, id):
        _admin(info)
        application = DriverApplication.objects.select_related("account", "taxi_vehicle_type").filter(pk=id).first()
        if application is None:
            fail("Solicitud no encontrada.", "NOT_FOUND")
        return application


class DriverApplicationInput(graphene.InputObjectType):
    service = graphene.String(required=True)
    name = graphene.String()
    email = graphene.String()
    phone = graphene.String()
    password = graphene.String()
    vehicle_type = graphene.String(required=True, name="vehicleType")
    vehicle_plate = graphene.String(name="vehiclePlate")
    vehicle_description = graphene.String(name="vehicleDescription")
    taxi_vehicle_type_id = graphene.ID(name="taxiVehicleTypeId")
    wheelchair_accessible = graphene.Boolean(name="wheelchairAccessible")
    offers_shared = graphene.Boolean(name="offersShared")
    offers_private = graphene.Boolean(name="offersPrivate")
    seats_total = graphene.Int(name="seatsTotal")
    identity_document = graphene.String(required=True, name="identityDocument")
    license_document = graphene.String(required=True, name="licenseDocument")
    vehicle_document = graphene.String(required=True, name="vehicleDocument")
    synthetic_data_confirmed = graphene.Boolean(required=True, name="syntheticDataConfirmed")


class SubmitDriverApplication(graphene.Mutation):
    class Arguments:
        input = DriverApplicationInput(required=True)

    id = graphene.ID()
    status = graphene.String()

    @staticmethod
    def mutate(_root, info, input):
        if not settings.DRIVER_REGISTRATION_TEST_MODE:
            fail("El registro de prueba está deshabilitado.", "REGISTRATION_DISABLED")
        if input.synthetic_data_confirmed is not True:
            fail("Confirma que todos los datos y documentos son ficticios.")
        if input.service not in DriverApplication.Service.values:
            fail("Selecciona taxi o reparto.")
        if input.vehicle_type not in RiderProfile.VehicleType.values:
            fail("Selecciona un vehículo válido.")
        if input.service == DriverApplication.Service.TAXI and input.vehicle_type != RiderProfile.VehicleType.CAR:
            fail("El registro de taxi de prueba solo admite carros.")
        plate = _text(input.vehicle_plate, "La placa", 16, required=input.vehicle_type != RiderProfile.VehicleType.BICYCLE)
        description = _text(input.vehicle_description, "La descripción del vehículo", 80)
        taxi_type = None
        seats = 1
        if input.service == DriverApplication.Service.TAXI:
            if not input.taxi_vehicle_type_id or not str(input.taxi_vehicle_type_id).isdigit():
                fail("Selecciona un tipo de carro.")
            taxi_type = TaxiVehicleType.objects.filter(pk=input.taxi_vehicle_type_id, is_active=True).first()
            if taxi_type is None:
                fail("El tipo de carro ya no está disponible.")
            seats = input.seats_total or 0
            if not 1 <= seats <= 12 or not (input.offers_shared or input.offers_private):
                fail("Indica de 1 a 12 asientos y al menos una modalidad de viaje.")
        documents = [
            (kind, *_document(value))
            for kind, value in zip(DOCUMENT_KINDS, (input.identity_document, input.license_document, input.vehicle_document))
        ]
        from accounts.schema import _account_from_request
        current = _account_from_request(info.context)
        if current and (current.role != DemoAccount.Role.RIDER or current.mode != DemoAccount.Mode.MULTI):
            fail("Solo una cuenta de repartidor puede vincularse.", "FORBIDDEN")
        if not current:
            name = _text(input.name, "El nombre", 120)
            email = _text(input.email, "El correo", 254).lower()
            phone = _text(input.phone, "El teléfono", 32)
            password = input.password or ""
            try:
                validate_email(email)
            except ValidationError:
                fail("Escribe un correo válido.")
            if not 8 <= len(password) <= 128:
                fail("La contraseña debe tener entre 8 y 128 caracteres.")
        try:
            with transaction.atomic():
                if current:
                    account = DemoAccount.objects.select_for_update().get(pk=current.pk)
                else:
                    account = DemoAccount.objects.create(
                        identifier=email, name=name, phone=phone, role=DemoAccount.Role.RIDER,
                        mode=DemoAccount.Mode.MULTI, password_hash=make_password(password), is_active=False,
                    )
                profile = RiderProfile.objects.filter(account=account).first()
                if (profile and profile.business_id and input.service == DriverApplication.Service.DELIVERY
                        and profile.vehicle_type != input.vehicle_type):
                    fail("El vehículo no coincide con tu perfil actual. Actualízalo antes de solicitar.")
                if profile and input.service == DriverApplication.Service.TAXI and TaxiDriver.objects.filter(rider=profile).exists():
                    fail("Esta cuenta ya tiene un perfil de taxi.")
                if profile and input.service == DriverApplication.Service.DELIVERY and profile.platform_delivery_approved:
                    fail("Esta cuenta ya está aprobada para reparto de plataforma.")
                application = DriverApplication.objects.create(
                    account=account, created_account=current is None, service=input.service, vehicle_type=input.vehicle_type,
                    vehicle_plate=plate.upper(), vehicle_description=description,
                    taxi_vehicle_type=taxi_type, wheelchair_accessible=bool(input.wheelchair_accessible),
                    offers_shared=bool(input.offers_shared), offers_private=bool(input.offers_private),
                    seats_total=seats, delete_documents_after=_ten_years_from(timezone.now()),
                )
                DriverApplicationDocument.objects.bulk_create([
                    DriverApplicationDocument(application=application, kind=kind, image=data, mime_type=mime)
                    for kind, data, mime in documents
                ])
        except IntegrityError:
            fail("Ya existe una cuenta con ese correo o una solicitud pendiente.")
        return SubmitDriverApplication(id=str(application.pk), status=application.status)


class ReviewDriverApplication(graphene.Mutation):
    class Arguments:
        id = graphene.UUID(required=True)
        approve = graphene.Boolean(required=True)

    Output = DriverApplicationType

    @staticmethod
    def mutate(_root, info, id, approve):
        admin = _admin(info)
        if not settings.DRIVER_REGISTRATION_TEST_MODE:
            fail("La revisión de solicitudes de prueba está deshabilitada.", "REGISTRATION_DISABLED")
        with transaction.atomic():
            application = DriverApplication.objects.select_for_update().filter(pk=id).first()
            if application is None:
                fail("Solicitud no encontrada.", "NOT_FOUND")
            if application.status != DriverApplication.Status.PENDING:
                fail("La solicitud ya fue revisada.")
            account = DemoAccount.objects.select_for_update().get(pk=application.account_id)
            if approve:
                if application.delete_documents_after <= timezone.now() or application.documents.count() != len(DOCUMENT_KINDS):
                    fail("Los documentos ya no están disponibles para revisión.")
                if not account.is_active and (
                    not application.created_account or RiderProfile.objects.filter(account=account).exists()
                ):
                    fail("La cuenta está inactiva. Reactívala antes de aprobar.")
                profile, _ = RiderProfile.objects.get_or_create(
                    account=account, defaults={"business": None, "vehicle_type": application.vehicle_type},
                )
                profile = RiderProfile.objects.select_for_update().get(pk=profile.pk)
                if (application.service == DriverApplication.Service.DELIVERY and profile.business_id
                        and profile.vehicle_type != application.vehicle_type):
                    fail("El vehículo de la cuenta cambió. Revisa la solicitud.")
                if application.service == DriverApplication.Service.DELIVERY:
                    profile.platform_delivery_approved = True
                    profile.vehicle_type = application.vehicle_type
                    profile.save(update_fields=["platform_delivery_approved", "vehicle_type", "updated_at"])
                else:
                    if not application.taxi_vehicle_type or not application.taxi_vehicle_type.is_active:
                        fail("El tipo de carro ya no está activo.")
                    if TaxiDriver.objects.filter(rider=profile).exists():
                        fail("Esta cuenta ya tiene un perfil de taxi.")
                    TaxiDriver.objects.create(
                        rider=profile, vehicle_type=application.taxi_vehicle_type,
                        vehicle_plate=application.vehicle_plate, vehicle_description=application.vehicle_description,
                        wheelchair_accessible=application.wheelchair_accessible,
                        offers_shared=application.offers_shared, offers_private=application.offers_private,
                        seats_total=application.seats_total, seats_free=application.seats_total,
                    )
                if application.created_account and not account.is_active:
                    account.is_active = True
                    account.save(update_fields=["is_active"])
            application.status = DriverApplication.Status.APPROVED if approve else DriverApplication.Status.REJECTED
            application.reviewed_at = timezone.now()
            application.reviewed_by = admin
            application.save(update_fields=["status", "reviewed_at", "reviewed_by"])
        return application
