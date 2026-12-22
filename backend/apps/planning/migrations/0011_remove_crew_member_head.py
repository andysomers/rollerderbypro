"""A crew's heads are derived from the position (HR and HNSO), so the stored head flag goes."""
from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [('planning', '0010_official_per_event')]
    operations = [migrations.RemoveField(model_name='eventcrewmember', name='is_head')]
