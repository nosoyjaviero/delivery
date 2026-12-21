from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("catalog", "0015_multivendorappearance")]

    operations = [
        migrations.AddField(
            model_name="productdeal",
            name="starts_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="productdeal",
            name="ends_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
