"""Fill a local database with a small, fake demo data set.

Safe to run again: everything is looked up by a fixed name, so a second run changes nothing.
Data is spread over three leagues (tenants) so multi-league behaviour can be tried: Home League (created by
the first migration) plus two extra ones. Two users belong to more than one league.
Only for local demo databases; it never deletes anything.
"""
from datetime import datetime, timezone

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.courses.html import plain_text_to_html
from apps.courses.models import Course, CourseParticipant, CourseSkill, CourseSkillUser, CourseTenant
from apps.stats.models import Game, GameTenant, Jam, League, Skater, Team, TeamColor, TeamLine
from apps.users.models import Tenant, User, UserTenant

# (username, display name, pronouns, derby number, roles)
SKATERS = [
    ('demo.rosie', 'Rosie Riot', 'she/her', '17', {'is_skater': True, 'is_contact_safe': True, 'is_trainer': True}),
    ('demo.wally', 'Wally Wrecker', 'they/them', '42', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.penny', 'Penny Pivot', 'she/her', '7', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.jack', 'Jack Jammer', 'he/him', '99', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.nina', 'Nina Nitro', 'she/her', '3', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.bo', 'Bo Blocker', 'he/him', '88', {'is_skater': True}),
    ('demo.ref', 'Ref Rhonda', 'she/her', '', {'is_bench': True}),
]
HARBOUR_SKATERS = [
    ('demo.harbour.maria', 'Maria Mayhem', 'she/her', '5', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.harbour.tim', 'Tim Tidal', 'he/him', '31', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.harbour.kai', 'Kai Keelhaul', 'they/them', '64', {'is_skater': True}),
    ('demo.harbour.coach', 'Coach Cora', 'she/her', '', {'is_trainer': True, 'is_administrator': True}),
]
MOUNTAIN_SKATERS = [
    ('demo.mountain.alex', 'Alex Avalanche', 'they/them', '12', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.mountain.ruth', 'Ruth Ridge', 'she/her', '58', {'is_skater': True, 'is_contact_safe': True}),
    ('demo.mountain.coach', 'Coach Carl', 'he/him', '', {'is_trainer': True, 'is_administrator': True}),
]
# Users who belong to several leagues, with a different derby number in each. The first league is where they
# start. Rosie is also a skater in Home League (see SKATERS); Sam only exists as a multi-league user.
TRAVELLERS = [
    ('demo.rosie', {'Home League': '17', 'Harbour Rollers': '117'}),
    ('demo.sam', {'Home League': '0', 'Harbour Rollers': '0', 'Mountain Rollers': '0'}),
]
SAM = ('demo.sam', 'Sam Switch', 'they/them', '0', {'is_skater': True, 'is_trainer': True, 'is_contact_safe': True})

# One entry per league (tenant). 'game' is (location, start date).
TENANTS = [
    {'name': 'Home League', 'short': '', 'description': 'The default league', 'skaters': SKATERS,
     'league': 'Demo Home Rollers', 'team': 'Home Rollers A', 'captain': 'Rosie Riot',
     'jammer': 'Jack Jammer', 'pivot': 'Penny Pivot', 'course_suffix': '',
     'opponent': ('Demo Derby Dolls', 'Dolls Dynamite', [
         ('Dina Mite', '1'), ('Crash Test', '13'), ('Axle Rose', '21'),
         ('Slam Dunk', '55'), ('Hit Parade', '66'), ('Lola Lap', '70')]),
     'game': ('Demo Arena', datetime(2026, 5, 16, 18, 0, tzinfo=timezone.utc))},
    {'name': 'Harbour Rollers', 'short': 'Harbour', 'description': 'Demo league by the water',
     'primary_color': '#1f77b4', 'secondary_color': '#aec7e8', 'skaters': HARBOUR_SKATERS,
     'league': 'Demo Harbour Rollers', 'team': 'Harbour Hurricanes', 'captain': 'Maria Mayhem',
     'jammer': 'Tim Tidal', 'pivot': 'Kai Keelhaul', 'course_suffix': ' (Harbour)',
     'opponent': ('Demo Dockside Dames', 'Dockside Dynamos', [
         ('Anchor Annie', '2'), ('Buoy Brawl', '9'), ('Captain Crunch', '44'),
         ('Gull Gutter', '77'), ('Sea Slam', '81')]),
     'game': ('Harbour Hall', datetime(2026, 6, 6, 17, 0, tzinfo=timezone.utc))},
    {'name': 'Mountain Rollers', 'short': 'Mountain', 'description': 'Demo league in the hills',
     'primary_color': '#2ca02c', 'secondary_color': '#98df8a', 'skaters': MOUNTAIN_SKATERS,
     'league': 'Demo Mountain Rollers', 'team': 'Mountain Maulers', 'captain': 'Alex Avalanche',
     'jammer': 'Ruth Ridge', 'pivot': 'Alex Avalanche', 'course_suffix': ' (Mountain)',
     'opponent': ('Demo Valley Vixens', 'Valley Vipers', [
         ('Vera Valley', '4'), ('Peak Punisher', '28'), ('Rocky Road', '36'), ('Cliff Hanger', '90')]),
     'game': ('Summit Gym', datetime(2026, 6, 20, 16, 0, tzinfo=timezone.utc))},
]
COURSES = [
    ('Demo Basic Skills', 'Skating fundamentals for new skaters.', 'SKATE', False, [
        ('Stopping', 'T-stop and plow stop at speed.', 'Stops'),
        ('Crossovers', 'Crossovers in both directions.', 'Turns'),
        ('Falling safely', 'Fall small and get up fast.', 'Falls'),
    ]),
    ('Demo Contact Basics', 'Hits and blocks, contact-safe skaters only.', 'CONTACT', True, [
        ('Hit and recover', 'Legal hit, then back in position.', 'Hits'),
        ('Wall building', 'Form and hold a two-skater wall.', 'Walls'),
    ]),
    ('Demo Rules Theory', 'Rulebook basics.', 'THEORY', False, [
        ('Scoring', 'How points are counted per pass.', 'Rules'),
        ('Penalties', 'Common penalties and their signals.', 'Rules'),
    ]),
]

# (period, jam number, lead team, team 1 score, team 2 score)
JAMS = [
    (1, 1, 1, 4, 0), (1, 2, 2, 0, 3), (1, 3, 1, 5, 2), (1, 4, None, 1, 1),
    (2, 1, 2, 2, 6), (2, 2, 1, 4, 1),
]


class Command(BaseCommand):
    help = 'Create fake demo data for three leagues (teams, skaters, a game with jams, courses). Safe to run again.'

    @transaction.atomic
    def handle(self, *args, **options):
        for spec in TENANTS:
            tenant, _ = Tenant.objects.get_or_create(name=spec['name'], defaults={
                'short_name': spec['short'], 'description': spec['description'],
                **{k: spec[k] for k in ('primary_color', 'secondary_color') if k in spec}})
            members = [self.user(tenant, *row) for row in spec['skaters']]
            own_team, opp_team = self.teams(tenant, spec)
            self.game(tenant, spec, own_team, opp_team)
            self.courses(tenant, spec, [u for u in members if u.is_skater])
        self.travellers()
        self.stdout.write(self.style.SUCCESS(
            f'Demo data ready: {len(TENANTS)} leagues, {User.objects.filter(username__startswith="demo.").count()} demo users, '
            f'{Game.objects.filter(tenants__name__in=[t["name"] for t in TENANTS]).count()} games.'))

    def user(self, tenant, username, display_name, pronouns, number, roles):
        user, created = User.objects.get_or_create(username=username, defaults={
            'display_name': display_name, 'pronouns': pronouns, 'current_tenant': tenant, **roles})
        if created:
            user.set_unusable_password()
            user.save(update_fields=['password'])
        UserTenant.objects.get_or_create(user=user, tenant=tenant, defaults={'derby_number': number})
        return user

    def travellers(self):
        """Put the multi-league users in each of their leagues, so switching leagues can be tried."""
        for username, numbers in TRAVELLERS:
            if username == SAM[0]:
                self.user(Tenant.objects.get(name=next(iter(numbers))), *SAM)
            user = User.objects.get(username=username)
            for name, number in numbers.items():
                UserTenant.objects.get_or_create(
                    user=user, tenant=Tenant.objects.get(name=name), defaults={'derby_number': number})

    def teams(self, tenant, spec):
        own_league, _ = League.objects.get_or_create(
            display_name=spec['league'], owner=tenant, defaults={'tenant': tenant})
        own_team, _ = Team.objects.get_or_create(league=own_league, display_name=spec['team'])
        for _username, display_name, _, number, roles in spec['skaters']:
            if roles.get('is_skater'):
                Skater.objects.get_or_create(team=own_team, derby_name=display_name, defaults={
                    'derby_number': number, 'is_jammer': display_name == spec['jammer'],
                    'is_pivot': display_name == spec['pivot'], 'is_captain': display_name == spec['captain']})
        TeamLine.objects.get_or_create(team=own_team, display_name='Line 1')

        opp_league_name, opp_team_name, opp_skaters = spec['opponent']
        opp_league, _ = League.objects.get_or_create(display_name=opp_league_name, owner=tenant)
        opp_team, _ = Team.objects.get_or_create(league=opp_league, display_name=opp_team_name)
        for name, number in opp_skaters:
            Skater.objects.get_or_create(team=opp_team, derby_name=name, defaults={'derby_number': number})
        TeamLine.objects.get_or_create(team=opp_team, display_name='Line 1')
        return own_team, opp_team

    def game(self, tenant, spec, team_1, team_2):
        location, start = spec['game']
        colors = list(TeamColor.objects.order_by('id')[:2])
        game, _ = Game.objects.get_or_create(
            start_date=start, location=location, team_1=team_1, team_2=team_2,
            defaults={
                'is_finished': True,
                'score_1': sum(j[3] for j in JAMS), 'score_2': sum(j[4] for j in JAMS),
                **{f'team_{field}_{k}': value for k, c in enumerate(colors, 1)
                   for field, value in (('color', c.code), ('color_name', c.name), ('color_hex', c.hex))},
            })
        GameTenant.objects.get_or_create(game=game, tenant=tenant)
        lines = {1: team_1.team_lines.first(), 2: team_2.team_lines.first()}
        jammer_1 = team_1.skaters.filter(is_jammer=True).first()
        for period, number, lead, score_1, score_2 in JAMS:
            Jam.objects.get_or_create(game=game, period=period, jam_number=number, defaults={
                'lead': lead, 'team_1_score': score_1, 'team_2_score': score_2,
                'team_1_line': lines[1], 'team_2_line': lines[2], 'team_1_jammer': jammer_1,
                'team_2_jammer': team_2.skaters.order_by('id').first()})

    def courses(self, tenant, spec, skaters):
        for base_name, description, category, contact_safe, skills in COURSES:
            course, _ = Course.objects.get_or_create(
                display_name=base_name + spec['course_suffix'], defaults={
                    'description': description, 'category_id': category, 'is_contact_safe': contact_safe})
            CourseTenant.objects.get_or_create(course=course, tenant=tenant)
            course_skills = [CourseSkill.objects.get_or_create(course=course, display_name=skill, defaults={
                'description': plain_text_to_html(text), 'category_id': category, 'sub_category': sub})[0]
                for skill, text, sub in skills]
            for number, user in enumerate(skaters):
                if contact_safe and not user.is_contact_safe:
                    continue
                CourseParticipant.objects.get_or_create(course=course, user=user)
                for position, skill in enumerate(course_skills):
                    # A spread of progress, so the skills pages show scores at different levels.
                    trainer = (number + position) % 4
                    CourseSkillUser.objects.get_or_create(user=user, course_skill=skill, defaults={
                        'self_score': min(trainer + 1, 3), 'trainer_score': trainer})
