import {CourseParticipantsState} from './course-participants.state';
import {CourseStatus} from '../../models/courses/domain/course-status';

describe('CourseParticipantsState', () => {
  const course: any = {id: 1};
  const user = (id: number, displayName: string, username = displayName.toLowerCase()): any => ({id, displayName, username});
  const part = (userId: number, over: any = {}): any => ({id: userId + 100, userId, status: CourseStatus.ENROLLED, isActive: true, ...over});

  function loaded(users: any[], participants: any[], skills: any[] = [], canWrite = false): CourseParticipantsState {
    return CourseParticipantsState.create().withCanWrite(canWrite).refresh(course, skills, participants, users);
  }

  const names = (s: CourseParticipantsState) => s.data.filteredInfos.map(i => i.displayName);

  describe('infos', () => {
    it('lists only users that are participants, sorted by display name', () => {
      const s = loaded([user(1, 'Zoe'), user(2, 'Amy'), user(3, 'Bob')], [part(1), part(3)]);
      expect(s.data.infos.map(i => i.displayName)).toEqual(['Bob', 'Zoe']);
    });

    it('breaks ties on equal display names with the username', () => {
      const s = loaded([user(1, 'Sam', 'sam_b'), user(2, 'Sam', 'sam_a')], [part(1), part(2)]);
      expect(s.data.infos.map(i => i.user.id)).toEqual([2, 1]);
    });

    it('ignores participants without a matching user', () => {
      expect(loaded([user(1, 'Zoe')], [part(1), part(9)]).data.infos.length).toBe(1);
    });

    it('maps the status to enrolled and passed', () => {
      const s = loaded([user(1, 'A'), user(2, 'B')], [part(1, {status: CourseStatus.ENROLLED}), part(2, {status: CourseStatus.PASSED})]);
      expect(s.data.infos.map(i => [i.isEnrolled, i.isPassed])).toEqual([[true, false], [false, true]]);
    });

    it('shows badges only to users who can write', () => {
      expect(loaded([user(1, 'A')], [part(1)], [], true).data.infos[0].showBadges).toBe(true);
      expect(loaded([user(1, 'A')], [part(1)], [], false).data.infos[0].showBadges).toBe(false);
    });

    it('title suffixes count active participants and skills', () => {
      const s = loaded([user(1, 'A'), user(2, 'B')], [part(1), part(2, {isActive: false})], [{isActive: true}, {isActive: false}]);
      expect(s.data.courseParticipantsTitleSuffix).toBe(' (1)');
      expect(s.data.courseSkillsTitleSuffix).toBe(' (1)');
    });
  });

  describe('filtering', () => {
    const users = () => [user(1, 'Anna'), user(2, 'Bert'), user(3, 'Annette')];
    const parts = () => [part(1), part(2, {isActive: false}), part(3)];

    it('hides inactive participants and lists them separately', () => {
      const s = loaded(users(), parts());
      expect(names(s)).toEqual(['Anna', 'Annette']);
      expect(s.data.inactiveInfos.map(i => i.displayName)).toEqual(['Bert']);
    });

    it('shows inactive ones inline when requested', () => {
      const s = loaded(users(), parts()).withShowInactive(true);
      expect(names(s)).toEqual(['Anna', 'Annette', 'Bert']);
      expect(s.data.inactiveInfos).toEqual([]);
    });

    it('searches case-insensitively over all participants including inactive ones', () => {
      expect(names(loaded(users(), parts()).withSearch('ANN'))).toEqual(['Anna', 'Annette']);
      const s = loaded(users(), parts()).withSearch('bert');
      expect(names(s)).toEqual(['Bert']);
      expect(s.data.inactiveInfos).toEqual([]);
    });

    it('reports nothing found for a search without matches', () => {
      expect(loaded(users(), parts()).withSearch('zzz').data.noInfosFound).toBe(true);
      expect(loaded(users(), parts()).withSearch('anna').data.noInfosFound).toBe(false);
    });

    it('reports nothing found without participants, but not when only inactive ones exist', () => {
      expect(loaded([], []).data.noInfosFound).toBe(true);
      expect(loaded([user(1, 'A')], [part(1, {isActive: false})]).data.noInfosFound).toBe(false);
    });

    it('lists everyone again when the search is cleared', () => {
      expect(names(loaded(users(), parts()).withSearch('bert').withSearch(undefined))).toEqual(['Anna', 'Annette']);
    });
  });

  it('sets loading, canWrite and query id', () => {
    expect(CourseParticipantsState.create().data.loading).toBe(true);
    const s = loaded([], []).withCanWrite(true).withQueryId(3).withLoading(true);
    expect(s.data.canWrite).toBe(true);
    expect(s.data.courseId).toBe(3);
    expect(s.data.loading).toBe(true);
  });
});
