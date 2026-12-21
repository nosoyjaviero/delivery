from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0004_deliveryzone"),
    ]

    operations = [
        migrations.AddField(
            model_name="storeconfiguration",
            name="firebase_vapid_key",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="storeconfiguration",
            name="measurement_id",
            field=models.CharField(blank=True, max_length=255),
        ),
    ]
