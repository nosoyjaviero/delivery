from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0005_demoaccount_favorite_restaurants"),
    ]

    operations = [
        migrations.AddField(
            model_name="demoaccount",
            name="favorite_products",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
