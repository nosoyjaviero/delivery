from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("taxi", "0005_trip_pickup_pin")]

    operations = [
        migrations.AddField(
            model_name="taxitrip", name="arrived_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="taxitrip", name="cancellation_requested_by",
            field=models.CharField(blank=True, max_length=8),
        ),
    ]
