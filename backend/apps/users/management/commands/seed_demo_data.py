"""Fill a local database with a small, fake demo data set.

Safe to run again: everything is looked up by a fixed name, so a second run changes nothing.
Everything lands in the 'Home League' tenant that the first migration creates.
Only for local demo databases; it never deletes anything.
"""
from datetime import datetime, timezone

from django.core.management.base import BaseCommand
from django.db import transaction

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

# League, team and skaters (derby name, number) of the opponent.
OPPONENT = ('Demo Derby Dolls', 'Dolls Dynamite', [
    ('Dina Mite', '1'), ('Crash Test', '13'), ('Axle Rose', '21'),
    ('Slam Dunk', '55'), ('Hit Parade', '66'), ('Lola Lap', '70'),
])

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

GAME_START = datetime(2026, 5, 16, 18, 0, tzinfo=timezone.utc)
GAME_LOCATION = 'Demo Arena'
# (period, jam number, lead team, team 1 score, team 2 score)
JAMS = [
    (1, 1, 1, 4, 0), (1, 2, 2, 0, 3), (1, 3, 1, 5, 2), (1, 4, None, 1, 1),
    (2, 1, 2, 2, 6), (2, 2, 1, 4, 1),
]


class Command(BaseCommand):
    help = 'Create fake demo data (league, teams, skaters, a game with jams, courses). Safe to run again.'

    @transaction.atomic
    def handle(self, *args, **options):
        home = Tenant.objects.get(name='Home League')
        users = self.users(home)
        own_team, opp_team = self.teams(home)
        self.game(home, own_team, opp_team)
        self.courses(home, users)
        self.stdout.write(self.style.SUCCESS(
            f'Demo data ready: {len(users)} users, 2 teams, {Jam.objects.count()} jams, {len(COURSES)} courses.'))

    def users(self, home):
        users = []
        for username, display_name, pronouns, number, roles in SKATERS:
            user, created = User.objects.get_or_create(username=username, defaults={
                'display_name': display_name, 'pronouns': pronouns, 'current_tenant': home, **roles})
            if created:
                user.set_unusable_password()
                user.save(update_fields=['password'])
            UserTenant.objects.get_or_create(user=user, tenant=home, defaults={'derby_number': number})
            users.append(user)
        return users

    def teams(self, home):
        own_league, _ = League.objects.get_or_create(
            display_name='Demo Home Rollers', owner=home, defaults={'tenant': home})
        own_team, _ = Team.objects.get_or_create(league=own_league, display_name='Home Rollers A')
        for _username, display_name, _, number, roles in SKATERS:
            if roles.get('is_skater'):
                Skater.objects.get_or_create(team=own_team, derby_name=display_name, defaults={
                    'derby_number': number, 'is_jammer': display_name == 'Jack Jammer',
                    'is_pivot': display_name == 'Penny Pivot', 'is_captain': display_name == 'Rosie Riot'})
        TeamLine.objects.get_or_create(team=own_team, display_name='Line 1')

        opp_league_name, opp_team_name, opp_skaters = OPPONENT
        opp_league, _ = League.objects.get_or_create(display_name=opp_league_name, owner=home)
        opp_team, _ = Team.objects.get_or_create(league=opp_league, display_name=opp_team_name)
        for name, number in opp_skaters:
            Skater.objects.get_or_create(team=opp_team, derby_name=name, defaults={'derby_number': number})
        TeamLine.objects.get_or_create(team=opp_team, display_name='Line 1')
        return own_team, opp_team

    def game(self, home, team_1, team_2):
        colors = list(TeamColor.objects.order_by('id')[:2])
        game, created = Game.objects.get_or_create(
            start_date=GAME_START, location=GAME_LOCATION, team_1=team_1, team_2=team_2,
            defaults={
                'is_finished': True,
                'score_1': sum(j[3] for j in JAMS), 'score_2': sum(j[4] for j in JAMS),
                **{f'team_{field}_{k}': value for k, c in enumerate(colors, 1)
                   for field, value in (('color', c.code), ('color_name', c.name), ('color_hex', c.hex))},
            })
        GameTenant.objects.get_or_create(game=game, tenant=home)
        lines = {1: team_1.team_lines.first(), 2: team_2.team_lines.first()}
        for period, number, lead, score_1, score_2 in JAMS:
            jammer_1 = team_1.skaters.filter(is_jammer=True).first()
            Jam.objects.get_or_create(game=game, period=period, jam_number=number, defaults={
                'lead': lead, 'team_1_score': score_1, 'team_2_score': score_2,
                'team_1_line': lines[1], 'team_2_line': lines[2], 'team_1_jammer': jammer_1,
                'team_2_jammer': team_2.skaters.order_by('id').first()})

    def courses(self, home, users):
        skaters = [u for u in users if u.is_skater]
        for name, description, category, contact_safe, skills in COURSES:
            course, _ = Course.objects.get_or_create(display_name=name, defaults={
                'description': description, 'category': category, 'is_contact_safe': contact_safe})
            CourseTenant.objects.get_or_create(course=course, tenant=home)
            course_skills = [CourseSkill.objects.get_or_create(course=course, display_name=skill, defaults={
                'description': text, 'category': category, 'sub_category': sub})[0]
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
