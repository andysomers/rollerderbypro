import {CourseSkillState} from './course-skill.state';
import {Action} from '../../models/action';
import {SkillCategory} from '../../models/courses/domain/skill-category';

const SKATE = new SkillCategory('SKATE', 'Skate Skills');
const CONTACT = new SkillCategory('CONTACT', 'Contact Skills');
const THEORY = new SkillCategory('THEORY', 'Gameplay & Strategy');

describe('CourseSkillState', () => {
  function skill(over: any = {}): any {
    return {
      id: 3,
      courseId: 1,
      displayName: 'Hockey stop',
      description: 'Stop hard',
      category: SKATE,
      subCategory: 'Stops',
      isActive: true,
      ...over,
    };
  }

  const user = (id: number, displayName: string): any => ({id, displayName});
  const participant = (userId: number, isActive = true): any => ({userId, isActive});
  const csu = (userId: number, trainerScore?: number, courseSkillId = 3): any => ({id: userId * 100, userId, courseSkillId, trainerScore});

  function loaded(
    s: any = skill(),
    actions: Action[] = [Action.EDIT],
    users: any[] = [],
    participants: any[] = [],
    csus: any[] = [],
  ): CourseSkillState {
    return CourseSkillState.create().withQueryIds(1, 3)
      .refresh({id: 1} as any, s === null ? undefined : s, csus, participants, users, actions);
  }

  describe('refresh', () => {
    it('copies the skill into the editable fields', () => {
      const s = loaded();
      expect(s.data.displayName).toBe('Hockey stop');
      expect(s.data.description).toBe('Stop hard');
      expect(s.data.category).toBe(SKATE);
      expect(s.data.subCategory).toBe('Stops');
      expect(s.data.isActive).toBe(true);
      expect(s.data.dirty).toBe(false);
      expect(s.data.loading).toBe(false);
      expect(s.data.valid).toBe(true);
    });

    it('uses defaults for a new skill and marks it invalid', () => {
      const s = loaded(null);
      expect(s.data.displayName).toBe('');
      expect(s.data.category).toBeUndefined();
      expect(s.data.isActive).toBe(true);
      expect(s.data.displayNameError).toBe('Skill name is required');
      expect(s.data.valid).toBe(false);
    });
  });

  describe('permissions', () => {
    it('reads edit and delete from the actions', () => {
      expect(loaded(skill(), [Action.READ]).canEdit).toBe(false);
      expect(loaded(skill(), [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(skill(), [Action.EDIT]).canDelete).toBe(false);
      expect(loaded(skill(), [Action.DELETE]).canDelete).toBe(true);
    });

    it('offers "add another" only for new skills and only to editors', () => {
      expect(loaded(null, [Action.EDIT]).canAddAnother).toBe(true);
      expect(loaded(null, [Action.READ]).canAddAnother).toBe(false);
      expect(loaded(skill(), [Action.EDIT]).canAddAnother).toBe(false);
    });
  });

  describe('validation', () => {
    it('requires a name of at least 3 characters', () => {
      expect(loaded().withDisplayName('').data.displayNameError).toBe('Skill name is required');
      expect(loaded().withDisplayName('ab').data.displayNameError).toBe('Skill name must be at least 3 characters');
      expect(loaded().withDisplayName('abc').data.displayNameError).toBe('');
    });

    it('is invalid without a category even with a good name', () => {
      const s = loaded(null).withDisplayName('Plow stop');
      expect(s.data.displayNameError).toBe('');
      expect(s.data.valid).toBe(false);
      expect(s.canSave).toBe(false);
    });

    it('becomes saveable with name and category', () => {
      const s = loaded(null).withDisplayName('Plow stop').withCategory(CONTACT);
      expect(s.data.valid).toBe(true);
      expect(s.canSave).toBe(true);
    });

    it('is not saveable right after loading and after an invalid change', () => {
      expect(loaded().canSave).toBe(false);
      expect(loaded().withDisplayName('x').canSave).toBe(false);
    });

    it('is saveable after changing description, sub category and active flag', () => {
      expect(loaded().withDescription('d').canSave).toBe(true);
      expect(loaded().withSubCategory('s').canSave).toBe(true);
      expect(loaded().withIsActive(false).canSave).toBe(true);
      expect(loaded().withIsActive(false).data.isActive).toBe(false);
    });
  });

  describe('request bodies', () => {
    it('toCourseSkill maps the editable fields and ids', () => {
      const s = loaded().withDisplayName('New name').withCategory(THEORY);
      expect(s.toCourseSkill()).toEqual({
        id: 3,
        courseId: 1,
        displayName: 'New name',
        description: 'Stop hard',
        category: THEORY,
        subCategory: 'Stops',
        isActive: true,
      });
    });

    it('toCourseSkillUser creates a passed record for a user without one', () => {
      expect(loaded().toCourseSkillUser(7)).toEqual({userId: 7, courseSkillId: 3, trainerScore: 100});
    });

    it('toCourseSkillUser toggles an existing passed record back to no score', () => {
      const s = loaded(skill(), [Action.EDIT], [], [], [csu(7, 100)]);
      expect(s.toCourseSkillUser(7)).toEqual({...csu(7, 100), trainerScore: undefined});
    });

    it('toCourseSkillUser sets 100 on an existing record with another score', () => {
      const s = loaded(skill(), [Action.EDIT], [], [], [csu(7, 40)]);
      expect(s.toCourseSkillUser(7).trainerScore).toBe(100);
      expect(s.toCourseSkillUser(7).id).toBe(700);
    });

    it('toCourseSkillUser ignores records of other users and other skills', () => {
      const s = loaded(skill(), [Action.EDIT], [], [], [csu(8, 100), csu(7, 100, 99)]);
      expect(s.toCourseSkillUser(7)).toEqual({userId: 7, courseSkillId: 3, trainerScore: 100});
    });
  });

  describe('participant infos', () => {
    const users = [user(1, 'Zoe'), user(2, 'Amy'), user(3, 'Bob')];

    it('lists active participants sorted by name with their passed state', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1), participant(2), participant(3, false)], [csu(1, 100), csu(2, 0)]);
      expect(s.data.courseParticipantInfos.map(i => [i.user.displayName, i.isPassed])).toEqual([['Amy', false], ['Zoe', true]]);
    });

    it('counts a trainer score from 60 as passed, like the other course views', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1), participant(2), participant(3)], [csu(1, 60), csu(2, 59), csu(3, 85)]);
      expect(s.data.courseParticipantInfos.map(i => [i.user.displayName, i.isPassed])).toEqual([['Amy', false], ['Bob', true], ['Zoe', true]]);
    });

    it('un-passes a skater with a passing score below 100 when the star is toggled', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1)], [csu(1, 70)]);
      expect(s.toCourseSkillUser(1).trainerScore).toBeUndefined();
    });

    it('does not count a full score of another skill', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1), participant(2)], [csu(1, undefined), csu(2, 100, 99)]);
      expect(s.data.courseParticipantInfos.map(i => i.isPassed)).toEqual([false, false]);
    });

    it('is empty for users who cannot edit', () => {
      const s = loaded(skill(), [Action.READ], users, [participant(1)], [csu(1, 100)]);
      expect(s.data.courseParticipantInfos).toEqual([]);
    });

    it('updates the passed state when a score is set', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1), participant(2)], [csu(1, 0), csu(2, 100)]);
      const after = s.withSkillScore(1, 100).withSkillScore(2, 0);
      const byName = (n: string) => after.data.courseParticipantInfos.find(i => i.user.displayName === n)!;
      expect(byName('Zoe').isPassed).toBe(true);
      expect(byName('Amy').isPassed).toBe(false);
      expect(after.data.courseSkillUsers.find(c => c.userId === 1)!.trainerScore).toBe(100);
    });

    it('does not touch other users or other skills when setting a score', () => {
      const s = loaded(skill(), [Action.EDIT], users, [participant(1)], [csu(1, 0), csu(2, 40), csu(1, 10, 99)]);
      const after = s.withSkillScore(1, 100);
      expect(after.data.courseSkillUsers.map(c => c.trainerScore)).toEqual([100, 40, 10]);
    });
  });

  it('sets loading and query ids', () => {
    const s = CourseSkillState.create().withLoading(false).withQueryIds(4, 5);
    expect(s.data.loading).toBe(false);
    expect(s.data.courseId).toBe(4);
    expect(s.data.courseSkillId).toBe(5);
  });
});
