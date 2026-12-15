import {CourseSkillsState} from './course-skills.state';
import {SkillCategory} from '../../models/courses/domain/skill-category';

const SKATE = new SkillCategory('SKATE', 'Skate Skills');
const THEORY = new SkillCategory('THEORY', 'Gameplay & Strategy');

describe('CourseSkillsState', () => {
  const course: any = {id: 1, displayName: 'Course'};
  let nextId = 1;

  function skill(name: string, over: any = {}): any {
    return {id: nextId++, courseId: 1, displayName: name, category: SKATE, subCategory: '', isActive: true, ...over};
  }

  const csu = (courseSkillId: number, trainerScore?: number): any => ({courseSkillId, trainerScore});

  function loaded(skills: any[], csus: any[] = [], participants: any[] = []): CourseSkillsState {
    return CourseSkillsState.create().refresh(course, skills, participants, csus);
  }

  const filtered = (s: CourseSkillsState) => s.data.filteredInfos.map(i => i.displayName);

  describe('infos', () => {
    it('sorts by name', () => {
      expect(loaded([skill('Zig'), skill('Alpha'), skill('Mid')]).data.infos.map(i => i.displayName)).toEqual(['Alpha', 'Mid', 'Zig']);
    });

    it('marks a skill passed from a trainer score of 60 and up', () => {
      const a = skill('A'), b = skill('B'), c = skill('C'), d = skill('D');
      const s = loaded([a, b, c, d], [csu(a.id, 60), csu(b.id, 59), csu(c.id, undefined)]);
      expect(s.data.infos.map(i => [i.displayName, i.isPassed])).toEqual([['A', true], ['B', false], ['C', false], ['D', false]]);
    });

    it('titles count the active skills and participants', () => {
      const s = loaded([skill('A'), skill('B', {isActive: false})], [], [{isActive: true}, {isActive: false}, {isActive: true}]);
      expect(s.data.courseSkillsTitleSuffix).toBe(' (1)');
      expect(s.data.courseParticipantsTitleSuffix).toBe(' (2)');
    });
  });

  describe('filtering', () => {
    const skills = () => [skill('Apple'), skill('Banana', {isActive: false}), skill('Cherry apple')];

    it('hides inactive skills by default and lists them separately', () => {
      const s = loaded(skills());
      expect(filtered(s)).toEqual(['Apple', 'Cherry apple']);
      expect(s.data.inactiveInfos.map(i => i.displayName)).toEqual(['Banana']);
    });

    it('shows inactive skills inline when requested and empties the separate list', () => {
      const s = loaded(skills()).withShowInactive(true);
      expect(filtered(s)).toEqual(['Apple', 'Banana', 'Cherry apple']);
      expect(s.data.inactiveInfos).toEqual([]);
    });

    it('searches case-insensitively, including inactive skills, with no separate inactive list', () => {
      const s = loaded(skills()).withSearch('AN');
      expect(filtered(s)).toEqual(['Banana']);
      expect(s.data.inactiveInfos).toEqual([]);
    });

    it('reports nothing found when the search matches nothing', () => {
      expect(loaded(skills()).withSearch('zzz').data.noInfosFound).toBe(true);
      expect(loaded(skills()).withSearch('apple').data.noInfosFound).toBe(false);
    });

    it('reports nothing found only when there are no skills at all without a search', () => {
      expect(loaded([]).data.noInfosFound).toBe(true);
      expect(loaded(skills()).data.noInfosFound).toBe(false);
    });

    it('does not report nothing found when only inactive skills exist', () => {
      expect(loaded([skill('Old', {isActive: false})]).data.noInfosFound).toBe(false);
    });
  });

  describe('sections follow the filters', () => {
    const names = (s: CourseSkillsState) => s.data.sectionInfos.flatMap(section => section.infos.map(i => i.displayName));
    const skills = () => [skill('Apple'), skill('Banana', {isActive: false}), skill('Cherry apple')];

    it('shows only matching skills in the sections after a search, and all again when cleared', () => {
      const s = loaded(skills()).withSearch('cherry');
      expect(names(s)).toEqual(['Cherry apple']);
      expect(names(s.withSearch(undefined))).toEqual(['Apple', 'Cherry apple']);
    });

    it('adds inactive skills to the sections when show inactive is switched on, and removes them when off', () => {
      const s = loaded(skills()).withShowInactive(true);
      expect(names(s)).toEqual(['Apple', 'Banana', 'Cherry apple']);
      expect(names(s.withShowInactive(false))).toEqual(['Apple', 'Cherry apple']);
    });
  });

  describe('sections', () => {
    it('groups visible skills by category display name in order of appearance', () => {
      const s = loaded([
        skill('B skate', {category: SKATE}),
        skill('A theory', {category: THEORY}),
        skill('A skate', {category: SKATE}),
      ]);
      // infos are sorted by name first: 'A skate', 'A theory', 'B skate'
      expect(s.data.sectionInfos.map(x => x.category)).toEqual(['Skate Skills', 'Gameplay & Strategy']);
      expect(s.data.sectionInfos[0].infos.map(i => i.displayName)).toEqual(['A skate', 'B skate']);
    });

    it('sorts within a section by sub category then name', () => {
      const s = loaded([
        skill('Z', {subCategory: 'Alpha'}),
        skill('A', {subCategory: 'Beta'}),
        skill('B', {subCategory: 'Alpha'}),
      ]);
      expect(s.data.sectionInfos[0].infos.map(i => i.displayName)).toEqual(['B', 'Z', 'A']);
    });

    it('shows a sub category only on the first skill of that sub category', () => {
      const s = loaded([
        skill('A', {subCategory: 'Alpha'}),
        skill('B', {subCategory: 'Alpha'}),
        skill('C', {subCategory: 'Beta'}),
        skill('D', {subCategory: 'Beta'}),
      ]);
      expect(s.data.sectionInfos[0].infos.map(i => i.subCategory)).toEqual(['Alpha', undefined, 'Beta', undefined]);
    });

    it('has no sections without visible skills', () => {
      expect(loaded([skill('Old', {isActive: false})]).data.sectionInfos).toEqual([]);
    });
  });

  it('sets loading, canWrite and query id', () => {
    expect(CourseSkillsState.create().data.loading).toBe(true);
    const s = loaded([]).withCanWrite(true).withQueryId(9).withLoading(true);
    expect(s.data.canWrite).toBe(true);
    expect(s.data.courseId).toBe(9);
    expect(s.data.loading).toBe(true);
  });
});
