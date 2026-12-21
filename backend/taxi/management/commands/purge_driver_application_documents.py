from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from taxi.models import DriverApplication


class Command(BaseCommand):
    help = "Delete expired driver application documents."

    def handle(self, *args, **options):
        now = timezone.now()
        ids = DriverApplication.objects.filter(
            delete_documents_after__lte=now, documents_deleted_at__isnull=True,
        ).values_list("pk", flat=True)
        total = 0
        for application_id in ids.iterator():
            with transaction.atomic():
                application = DriverApplication.objects.select_for_update().get(pk=application_id)
                if application.documents_deleted_at is not None or application.delete_documents_after > now:
                    continue
                application.documents.all().delete()
                application.documents_deleted_at = now
                application.save(update_fields=["documents_deleted_at"])
                total += 1
        self.stdout.write(f"Documentos eliminados de {total} solicitudes.")
