from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0018_riderprofile_platform_delivery_approved"),
    ]

    operations = [
        migrations.AddField(
            model_name="riderprofile",
            name="encrypted_bank_details",
            field=models.BinaryField(blank=True, null=True),
        ),
    ]
