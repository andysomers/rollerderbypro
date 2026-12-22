from django.db import migrations


def rename(apps, old, new):
    CrewAssignment = apps.get_model("planning", "CrewAssignment")
    OfficialApplication = apps.get_model("planning", "OfficialApplication")
    CrewAssignment.objects.filter(position=old).update(position=new)
    for application in OfficialApplication.objects.all():
        if old in application.positions:
            application.positions = [new if code == old else code for code in application.positions]
            application.save(update_fields=["positions"])


def forwards(apps, schema_editor):
    rename(apps, "ALTN", "ALTNSO")


def backwards(apps, schema_editor):
    rename(apps, "ALTNSO", "ALTN")


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0007_crew_choice_levels_and_change_history"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
