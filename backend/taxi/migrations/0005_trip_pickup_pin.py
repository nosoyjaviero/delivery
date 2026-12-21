import secrets

from django.db import migrations, models


def create_existing_pins(apps, schema_editor):
    trips = apps.get_model("taxi", "TaxiTrip")
    for trip in trips.objects.using(schema_editor.connection.alias).filter(status="ACCEPTED").iterator():
        trip.pickup_pin = f"{secrets.randbelow(1000000):06d}"
        trip.save(update_fields=["pickup_pin"])


class Migration(migrations.Migration):
    dependencies = [("taxi", "0004_taxiroadsegment_and_more")]

    operations = [
        migrations.AddField(model_name="taxitrip", name="pickup_pin", field=models.CharField(blank=True, max_length=6)),
        migrations.AddField(model_name="taxitrip", name="pin_failures", field=models.PositiveSmallIntegerField(default=0)),
        migrations.AddField(model_name="taxitrip", name="pin_locked_until", field=models.DateTimeField(blank=True, null=True)),
        migrations.AddField(model_name="taxitrip", name="cancellation_reason", field=models.CharField(blank=True, max_length=255)),
        migrations.RunPython(create_existing_pins, migrations.RunPython.noop),
    ]
