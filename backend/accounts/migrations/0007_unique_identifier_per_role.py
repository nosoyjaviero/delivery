from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0006_demoaccount_favorite_products"),
    ]

    operations = [
        migrations.AlterField(
            model_name="demoaccount",
            name="identifier",
            field=models.CharField(max_length=254),
        ),
        migrations.AddConstraint(
            model_name="demoaccount",
            constraint=models.UniqueConstraint(
                fields=("identifier", "role"),
                name="accounts_unique_identifier_per_role",
            ),
        ),
    ]
