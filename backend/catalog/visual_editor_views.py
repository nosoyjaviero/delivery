import json
import uuid
from functools import wraps
from io import BytesIO

from PIL import Image, UnidentifiedImageError
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.validators import URLValidator
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import JsonResponse
from django.utils.text import slugify
from django.views.decorators.csrf import csrf_exempt

from accounts.models import DemoAccount
from accounts.schema import _account_from_request
from .models import Banner, BusinessProfile, Cuisine, MultiVendorAppearance, Restaurant, ShopType


def admin_only(view):
    @csrf_exempt
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        account = _account_from_request(request)
        if account is None:
            return JsonResponse({"error": "Inicia sesión como administrador."}, status=401)
        if account.role != DemoAccount.Role.ADMIN:
            return JsonResponse({"error": "Se requiere acceso de administrador."}, status=403)
        return view(request, *args, **kwargs)

    return wrapped


def _text(data, key, limit, required=False):
    value = data.get(key, "")
    if not isinstance(value, str) or len(value.strip()) > limit:
        raise ValueError(f"El campo {key} no es válido.")
    value = value.strip()
    if required and not value:
        raise ValueError(f"El campo {key} es obligatorio.")
    return value


def _image(data):
    value = _text(data, "image", 200)
    if value:
        try:
            URLValidator(schemes=["http", "https"])(value)
        except ValidationError as error:
            raise ValueError("La dirección de la imagen no es válida.") from error
    return value


def _active(data):
    value = data.get("isActive")
    if not isinstance(value, bool):
        raise ValueError("El estado debe ser verdadero o falso.")
    return value


def _body(request):
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError) as error:
        raise ValueError("La solicitud no contiene JSON válido.") from error
    if not isinstance(data, dict):
        raise ValueError("La solicitud no es válida.")
    return data


def public_appearance(request):
    if request.method != "GET":
        return JsonResponse({"error": "Método no permitido."}, status=405)
    item = MultiVendorAppearance.objects.filter(pk=1).first()
    return JsonResponse({"appearance": {
        "name": item.name, "logo": item.logo, "footerSections": item.footer_sections,
    } if item else None})


@admin_only
def editor_appearance(request):
    if request.method != "PUT":
        return JsonResponse({"error": "Método no permitido."}, status=405)
    try:
        data = _body(request)
        name = _text(data, "name", 100, required=True)
        logo = _image({"image": data.get("logo", "")})
        sections = data.get("footerSections")
        if sections is not None:
            if not isinstance(sections, list) or len(sections) > 6:
                raise ValueError("El pie admite hasta 6 secciones.")
            cleaned = []
            for section in sections:
                if not isinstance(section, dict):
                    raise ValueError("La sección del pie no es válida.")
                title = _text(section, "title", 100, required=True)
                links = section.get("links")
                if not isinstance(links, list) or len(links) > 10:
                    raise ValueError("Cada sección admite hasta 10 enlaces.")
                entries = []
                for link in links:
                    if not isinstance(link, dict):
                        raise ValueError("El enlace no es válido.")
                    label = _text(link, "label", 100, required=True)
                    url = _text(link, "url", 500, required=True)
                    if any(ord(char) < 32 or ord(char) == 127 for char in url):
                        raise ValueError("La dirección del enlace no es válida.")
                    if not (url.startswith("/") and not url.startswith("//") and "\\" not in url):
                        try:
                            URLValidator(schemes=["http", "https"])(url)
                        except ValidationError as error:
                            raise ValueError("La dirección del enlace no es válida.") from error
                    entries.append({"label": label, "url": url})
                cleaned.append({"title": title, "links": entries})
            sections = cleaned
        MultiVendorAppearance.objects.update_or_create(
            pk=1, defaults={"name": name, "logo": logo, "footer_sections": sections}
        )
        return JsonResponse({"saved": True})
    except ValueError as error:
        return JsonResponse({"error": str(error)}, status=400)


def _slug(model, name):
    limit = model._meta.get_field("slug").max_length
    base = slugify(name)[:limit].strip("-")
    if not base:
        raise ValueError("El nombre debe contener letras o números.")
    value = base
    while model.objects.filter(slug=value).exists():
        value = f"{base[:limit - 7]}-{uuid.uuid4().hex[:6]}"
    return value


def _businesses():
    return Restaurant.objects.filter(
        Q(business_profile__isnull=True) | Q(business_profile__mode=BusinessProfile.Mode.MULTI)
    )


def _serialize():
    types = [
        {"id": item.pk, "name": item.name, "image": item.image,
         "isActive": item.is_active, "slug": item.slug}
        for item in ShopType.objects.all()
    ]
    categories = [
        {"id": item.pk, "name": item.name, "image": item.image,
         "description": item.description, "isActive": item.is_active, "baseType": item.shop_type}
        for item in Cuisine.objects.all()
    ]
    banners = [
        {"id": item.pk, "title": item.title, "description": item.description,
         "image": item.file, "isActive": item.is_active, "action": item.action,
         "screen": item.screen, "shopType": item.shop_type, "slug": item.slug}
        for item in Banner.objects.filter(storefront=Banner.Storefront.MULTI)
    ]
    businesses = [
        {"id": item.pk, "name": item.name, "slug": item.slug, "baseType": item.shop_type,
         "typeIds": [category.pk for category in item.discovery_shop_types.all()],
         "categoryIds": [category.pk for category in item.cuisines.all()]}
        for item in _businesses().prefetch_related("discovery_shop_types", "cuisines")
    ]
    return {"types": types, "categories": categories, "banners": banners,
            "businesses": businesses}


def _save(kind, data, item=None):
    if kind == "types":
        name = _text(data, "name", 80, required=True)
        if item is None:
            item = ShopType(slug=_slug(ShopType, name))
        item.name, item.image, item.is_active = name, _image(data), _active(data)
    elif kind == "categories":
        name = _text(data, "name", 120, required=True)
        if item is None:
            item = Cuisine(slug=_slug(Cuisine, name))
        item.name = name
        item.description = _text(data, "description", 2000)
        item.image, item.is_active = _image(data), _active(data)
        base_type = _text(data, "baseType", 24, required=True)
        if base_type not in Cuisine.ShopType.values:
            raise ValueError("El tipo de categoría no es válido.")
        item.shop_type = base_type
    elif kind == "banners":
        if item is None:
            item = Banner(storefront=Banner.Storefront.MULTI)
        item.title = _text(data, "title", 160, required=True)
        item.description = _text(data, "description", 2000)
        item.file, item.is_active = _image(data), _active(data)
        item.action = _text(data, "action", 64)
        item.screen = _text(data, "screen", 64)
        item.shop_type = _text(data, "shopType", 24)
        item.slug = _text(data, "slug", 180)
    else:
        raise ValueError("Sección desconocida.")
    item.save()
    return item


@admin_only
def editor_collection(request):
    if request.method == "GET":
        return JsonResponse(_serialize())
    if request.method != "POST":
        return JsonResponse({"error": "Método no permitido."}, status=405)
    try:
        data = _body(request)
        with transaction.atomic():
            item = _save(data.get("kind"), data)
        return JsonResponse({"id": item.pk}, status=201)
    except (ValueError, IntegrityError) as error:
        return JsonResponse({"error": str(error)}, status=400)


def _ids(data, key, model):
    values = data.get(key)
    if not isinstance(values, list) or any(type(value) is not int for value in values):
        raise ValueError("La selección de categorías no es válida.")
    values = set(values)
    queryset = model.objects.filter(pk__in=values)
    if queryset.count() != len(values):
        raise ValueError("Una categoría seleccionada ya no existe.")
    return queryset


@admin_only
def editor_item(request, kind, pk):
    if request.method != "PUT":
        return JsonResponse({"error": "Método no permitido."}, status=405)
    models = {
        "types": ShopType.objects.all(),
        "categories": Cuisine.objects.all(),
        "banners": Banner.objects.filter(storefront=Banner.Storefront.MULTI),
        "businesses": _businesses(),
    }
    if kind not in models:
        return JsonResponse({"error": "Sección desconocida."}, status=404)
    item = models[kind].filter(pk=pk).first()
    if item is None:
        return JsonResponse({"error": "Elemento no encontrado."}, status=404)
    try:
        data = _body(request)
        with transaction.atomic():
            if kind == "businesses":
                types = _ids(data, "typeIds", ShopType)
                categories = _ids(data, "categoryIds", Cuisine)
                item.discovery_shop_types.set(types)
                item.cuisines.set(categories)
            else:
                _save(kind, data, item)
        return JsonResponse({"id": item.pk})
    except (ValueError, IntegrityError) as error:
        return JsonResponse({"error": str(error)}, status=400)


@admin_only
def editor_upload(request):
    if request.method != "POST":
        return JsonResponse({"error": "Método no permitido."}, status=405)
    upload = request.FILES.get("image")
    if not upload or upload.size > 5 * 1024 * 1024:
        return JsonResponse({"error": "Selecciona una imagen de hasta 5 MB."}, status=400)
    try:
        with Image.open(upload) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"}:
                raise ValueError("Usa una imagen PNG, JPEG o WebP.")
            if image.width * image.height > 20_000_000:
                raise ValueError("La imagen es demasiado grande.")
            image.load()
            clean = image.convert("RGBA" if "A" in image.getbands() else "RGB")
            output = BytesIO()
            clean.save(output, format="PNG", optimize=True)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError) as error:
        return JsonResponse({"error": str(error) or "La imagen no es válida."}, status=400)
    name = f"visual-editor/{uuid.uuid4().hex}.png"
    url = request.build_absolute_uri(default_storage.url(name))
    if len(url) > 200:
        return JsonResponse({"error": "La dirección del servidor es demasiado larga."}, status=400)
    default_storage.save(name, ContentFile(output.getvalue()))
    return JsonResponse({"url": url}, status=201)
