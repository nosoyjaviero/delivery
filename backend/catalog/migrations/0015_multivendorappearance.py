from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("catalog", "0014_visual_editor")]

    operations = [
        migrations.CreateModel(
            name="MultiVendorAppearance",
            fields=[
                ("id", models.PositiveSmallIntegerField(default=1, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=100)),
                ("logo", models.URLField(blank=True)),
                ("footer_sections", models.JSONField(blank=True, default=None, null=True)),
            ],
        ),
    ]
