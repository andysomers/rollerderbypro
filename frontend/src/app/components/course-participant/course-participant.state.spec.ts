import {CourseParticipantState} from './course-participant.state';
import {Action} from '../../models/action';
import {CourseStatus} from '../../models/courses/domain/course-status';
import {SkillCategory} from '../../models/courses/domain/skill-category';

const SKATE = new SkillCategory('SKATE', 'Skate Skills');
const CONTACT = new SkillCategory('CONTACT', 'Contact Skills');

describe('CourseParticipantState', () => {
  const alice: any = {id: 4, displayName: 'Alice'};
  const bob: any = {id: 5, displayName: 'Bob'};
  let nextId = 1;

  function skill(name: string, over: any = {}): any {
    return {id: nextId++, courseId: 1, displayName: name, category: SKATE, subCategory: '', isActive: true, ...over};
  }

  const participant = (over: any = {}): any => ({id: 20, courseId: 1, userId: 4, status: CourseStatus.PASSED, isActive: false, ...over});
  const csu = (userId: number, courseSkillId: number, trainerScore?: number): any => ({id: 1000 + courseSkillId, userId, courseSkillId, trainerScore});

  function loaded(
    p: any = participant(),
    actions: Action[] = [Action.EDIT],
    skills: any[] = [],
    csus: any[] = [],
  ): CourseParticipantState {
    return CourseParticipantState.create().withQueryIds(1, p ? p.id : undefined)
      .refresh({id: 1} as any, p === null ? undefined : p, [alice, bob], skills, csus, actions);
  }

  describe('refresh', () => {
    it('loads the participant fields and resolves the user', () => {
      const s = loaded();
      expect(s.data.user).toBe(alice);
      expect(s.data.status).toBe(CourseStatus.PASSED);
      expect(s.data.isActive).toBe(false);
      expect(s.data.dirty).toBe(false);
      expect(s.data.loading).toBe(false);
      expect(s.data.valid).toBe(true);
    });

    it('defaults a new participant to active, enrolled and without user', () => {
      const s = loaded(null);
      expect(s.data.user).toBeUndefined();
      expect(s.data.status).toBe(CourseStatus.ENROLLED);
      expect(s.data.isActive).toBe(true);
      expect(s.data.userError).toBe('User is required');
      expect(s.data.valid).toBe(false);
    });
  });

  describe('permissions', () => {
    it('edit rights come from the edit action, delete from the delete action', () => {
      expect(loaded(participant(), [Action.READ]).canEdit).toBe(false);
      expect(loaded(participant(), [Action.READ]).canEditScore).toBe(false);
      expect(loaded(participant(), [Action.EDIT]).canEdit).toBe(true);
      expect(loaded(participant(), [Action.EDIT]).canEditScore).toBe(true);
      expect(loaded(participant(), [Action.DELETE]).canDelete).toBe(true);
      expect(loaded(participant(), [Action.EDIT]).canDelete).toBe(false);
    });

    it('can choose the user only for a new participant', () => {
      expect(loaded(null, [Action.EDIT]).canEditUser).toBe(true);
      expect(loaded(null, [Action.READ]).canEditUser).toBe(false);
      expect(loaded(participant(), [Action.EDIT]).canEditUser).toBe(false);
    });

    it('offers "add another" only for new participants and only to editors', () => {
      expect(loaded(null, [Action.EDIT]).canAddAnother).toBe(true);
      expect(loaded(null, [Action.READ]).canAddAnother).toBe(false);
      expect(loaded(participant(), [Action.EDIT]).canAddAnother).toBe(false);
    });

    it('score choices run from 0 to 100 in steps of 20', () => {
      expect(CourseParticipantState.create().data.scores).toEqual([0, 20, 40, 60, 80, 100]);
    });
  });

  describe('validation and saving', () => {
    it('needs a user before it can be saved', () => {
      const s = loaded(null).withStatus(CourseStatus.PASSED);
      expect(s.data.userError).toBe('User is required');
      expect(s.canSave).toBe(false);
    });

    it('is saveable after choosing a user', () => {
      const s = loaded(null).withUser(bob);
      expect(s.data.user).toBe(bob);
      expect(s.data.userError).toBe('');
      expect(s.canSave).toBe(true);
    });

    it('is not saveable right after loading', () => {
      expect(loaded().canSave).toBe(false);
    });

    it('is saveable after changing status or active flag', () => {
      expect(loaded().withStatus(CourseStatus.ENROLLED).canSave).toBe(true);
      expect(loaded().withStatus(CourseStatus.ENROLLED).data.status).toBe(CourseStatus.ENROLLED);
      expect(loaded().withIsActive(true).canSave).toBe(true);
      expect(loaded().withIsActive(true).data.isActive).toBe(true);
    });
  });

  describe('request bodies', () => {
    it('toCourseParticipant maps ids, user, status and active flag', () => {
      expect(loaded().toCourseParticipant()).toEqual({
        id: 20, courseId: 1, userId: 4, status: CourseStatus.PASSED, isActive: false,
      });
    });

    it('toCourseParticipant has no user id before a user is chosen', () => {
      expect(loaded(null).toCourseParticipant().userId).toBeUndefined();
    });

    it('toCourseSkillUser creates a passed record when none exists', () => {
      expect(loaded().toCourseSkillUser(9)).toEqual({userId: 4, courseSkillId: 9, trainerScore: 100});
    });

    it('toCourseSkillUser toggles a score of 100 back to no score', () => {
      const s = loaded(participant(), [Action.EDIT], [], [csu(4, 9, 100)]);
      expect(s.toCourseSkillUser(9)).toEqual({...csu(4, 9, 100), trainerScore: undefined});
    });

    it('toCourseSkillUser clears a passing score below 100, as the star shows it as passed', () => {
      const s = loaded(participant(), [Action.EDIT], [], [csu(4, 9, 80)]);
      expect(s.toCourseSkillUser(9)).toEqual({...csu(4, 9, 80), trainerScore: undefined});
    });

    it('toCourseSkillUser sets 100 on an existing record with a score below the pass mark', () => {
      const s = loaded(participant(), [Action.EDIT], [], [csu(4, 9, 20)]);
      expect(s.toCourseSkillUser(9)).toEqual({...csu(4, 9, 20), trainerScore: 100});
    });

    it('toCourseSkillUser ignores records of other users', () => {
      const s = loaded(participant(), [Action.EDIT], [], [csu(5, 9, 100)]);
      expect(s.toCourseSkillUser(9)).toEqual({userId: 4, courseSkillId: 9, trainerScore: 100});
    });
  });

  describe('skill sections', () => {
    it('groups skills by category and marks passed ones for this participant only (60 and up)', () => {
      const a = skill('A'), b = skill('B'), c = skill('C', {category: CONTACT});
      const s = loaded(participant(), [Action.EDIT], [a, b, c], [csu(4, a.id, 60), csu(4, b.id, 59), csu(5, c.id, 100)]);
      expect(s.data.courseSkillSectionInfos.map(x => x.category)).toEqual(['Skate Skills', 'Contact Skills']);
      expect(s.data.courseSkillSectionInfos[0].infos.map(i => [i.displayName, i.isPassed])).toEqual([['A', true], ['B', false]]);
      expect(s.data.courseSkillSectionInfos[1].infos.map(i => [i.displayName, i.isPassed])).toEqual([['C', false]]);
    });

    it('sorts within a section by sub category then name and shows each sub category once', () => {
      const s = loaded(participant(), [Action.EDIT], [
        skill('Z', {subCategory: 'Alpha'}),
        skill('A', {subCategory: 'Beta'}),
        skill('B', {subCategory: 'Alpha'}),
      ]);
      const infos = s.data.courseSkillSectionInfos[0].infos;
      expect(infos.map(i => i.displayName)).toEqual(['B', 'Z', 'A']);
      expect(infos.map(i => i.subCategory)).toEqual(['Alpha', undefined, 'Beta']);
    });

    it('has no sections without skills', () => {
      expect(loaded().data.courseSkillSectionInfos).toEqual([]);
    });

    it('setting a score updates the passed flag around the 60 boundary', () => {
      const a = skill('A');
      const s = loaded(participant(), [Action.EDIT], [a], [csu(4, a.id, 0)]);
      const passed = s.withSkillScore(a.id, 60);
      expect(passed.data.courseSkillSectionInfos[0].infos[0].isPassed).toBe(true);
      expect(passed.data.courseSkillUsers[0].trainerScore).toBe(60);
      expect(passed.withSkillScore(a.id, 40).data.courseSkillSectionInfos[0].infos[0].isPassed).toBe(false);
    });

    it('setting a score leaves records of other users and skills alone', () => {
      const a = skill('A');
      const s = loaded(participant(), [Action.EDIT], [a], [csu(4, a.id, 0), csu(5, a.id, 20), csu(4, 99, 40)]);
      expect(s.withSkillScore(a.id, 100).data.courseSkillUsers.map(c => c.trainerScore)).toEqual([100, 20, 40]);
    });

    it('does not mark the state dirty when a score changes', () => {
      const a = skill('A');
      expect(loaded(participant(), [Action.EDIT], [a], [csu(4, a.id, 0)]).withSkillScore(a.id, 80).data.dirty).toBe(false);
    });
  });

  it('sets loading and query ids', () => {
    const s = CourseParticipantState.create().withLoading(false).withQueryIds(2, 3);
    expect(s.data.loading).toBe(false);
    expect(s.data.courseId).toBe(2);
    expect(s.data.courseParticipantId).toBe(3);
  });
});
