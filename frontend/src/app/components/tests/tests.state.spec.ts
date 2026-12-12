import {TestsState} from './tests.state';
import {TestType} from '../../models/learning/domain/test-type';
import {TestCategory} from '../../models/learning/domain/test-category';
import {TestDifficulty} from '../../models/learning/domain/test-difficulty';

describe('TestsState', () => {
  let nextId = 1;

  function t(name: string, over: any = {}): any {
    return {
      id: nextId++,
      displayName: name,
      description: '',
      type: TestType.PRACTICE,
      category: TestCategory.RULES,
      difficulty: TestDifficulty.EASY,
      isPublic: true,
      ...over,
    };
  }

  const names = (list: any[]) => list.map(x => x.displayName);

  function loaded(tests: any[], canManage = false): TestsState {
    return TestsState.create().withCanManage(canManage).refresh(tests);
  }

  describe('grouping', () => {
    it('puts mandatory tests first and regular tests second', () => {
      const s = loaded([t('R', {type: TestType.TEST}), t('M', {type: TestType.MANDATORY})]);
      expect(names(s.data.realTests[0])).toEqual(['M']);
      expect(names(s.data.realTests[1])).toEqual(['R']);
    });

    it('groups practice and unavailable tests by category in category order', () => {
      const s = loaded([
        t('rules', {category: TestCategory.RULES}),
        t('rookie', {category: TestCategory.ROOKIES}),
        t('other', {category: TestCategory.OTHER, type: TestType.NONE}),
        t('strat', {category: TestCategory.STRATEGIES}),
      ]);
      // TestCategory.VALUES: ROOKIES, RULES, STRATEGIES, OFFICIATING_RULES, OTHER
      expect(s.data.practiceTests.map(names)).toEqual([['rookie'], ['rules'], ['strat'], [], ['other']]);
    });

    it('does not list graded tests as practice tests', () => {
      const s = loaded([t('R', {type: TestType.TEST}), t('M', {type: TestType.MANDATORY})]);
      expect(s.data.practiceTests.every(group => group.length === 0)).toBe(true);
    });

    it('sorts by difficulty first, then by name', () => {
      const s = loaded([
        t('b hard', {difficulty: TestDifficulty.HARD}),
        t('z easy', {difficulty: TestDifficulty.EASY}),
        t('a medium', {difficulty: TestDifficulty.MEDIUM}),
        t('a easy', {difficulty: TestDifficulty.EASY}),
        t('unknown', {difficulty: TestDifficulty.UNKNOWN}),
      ]);
      expect(names(s.data.practiceTests[1])).toEqual(['a easy', 'z easy', 'a medium', 'b hard', 'unknown']);
    });
  });

  describe('visibility of non-public tests', () => {
    const tests = () => [
      t('public', {type: TestType.TEST}),
      t('hidden', {type: TestType.TEST, isPublic: false}),
      t('public practice'),
      t('hidden practice', {isPublic: false}),
    ];

    it('hides non-public tests from users who cannot manage', () => {
      const s = loaded(tests(), false);
      expect(names(s.data.realTests[1])).toEqual(['public']);
      expect(names(s.data.practiceTests[1])).toEqual(['public practice']);
    });

    it('shows them to managers', () => {
      const s = loaded(tests(), true);
      expect(names(s.data.realTests[1])).toEqual(['hidden', 'public']);
      expect(names(s.data.practiceTests[1])).toEqual(['hidden practice', 'public practice']);
    });

    it('re-filters when the manage right changes after loading', () => {
      const s = loaded(tests(), false).withCanManage(true);
      expect(names(s.data.realTests[1])).toEqual(['hidden', 'public']);
    });
  });

  describe('search', () => {
    const tests = () => [
      t('Roller basics', {description: 'about skating'}),
      t('Penalties', {description: 'the ROLLER rules', type: TestType.TEST}),
      t('Hidden roller', {isPublic: false}),
      t('Other'),
    ];

    it('filters by name or description, case-insensitively', () => {
      const s = loaded(tests()).withSearch('roller');
      expect(names(s.data.filteredTests)).toEqual(['Penalties', 'Roller basics']);
    });

    it('does not find non-public tests unless managing', () => {
      expect(names(loaded(tests()).withSearch('hidden').data.filteredTests)).toEqual([]);
      expect(names(loaded(tests(), true).withSearch('hidden').data.filteredTests)).toEqual(['Hidden roller']);
    });

    it('lists everything when the search is cleared', () => {
      const s = loaded(tests()).withSearch('roller').withSearch('');
      expect(s.data.filteredTests.length).toBe(3);
    });

    it('stores the search', () => {
      expect(loaded(tests()).withSearch('x').data.search).toBe('x');
    });
  });

  describe('what to show', () => {
    it('shows real and practice sections without a search', () => {
      const s = loaded([t('R', {type: TestType.TEST}), t('P')]);
      expect(s.showRealTests).toBe(true);
      expect(s.showPracticeTests).toBe(true);
      expect(s.showFilteredTests).toBe(false);
      expect(s.showEmptyMessage).toBe(false);
    });

    it('shows only the sections that have tests', () => {
      expect(loaded([t('R', {type: TestType.TEST})]).showPracticeTests).toBe(false);
      expect(loaded([t('P')]).showRealTests).toBe(false);
    });

    it('shows only the filtered list during a search', () => {
      const s = loaded([t('R', {type: TestType.TEST}), t('P')]).withSearch('P');
      expect(s.showRealTests).toBe(false);
      expect(s.showPracticeTests).toBe(false);
      expect(s.showFilteredTests).toBe(true);
      expect(s.showEmptyMessage).toBe(false);
    });

    it('treats a blank search as no search', () => {
      const s = loaded([t('P')]).withSearch('   ');
      expect(s.showPracticeTests).toBe(true);
      expect(s.showFilteredTests).toBe(false);
    });

    it('shows the empty message without tests', () => {
      expect(loaded([]).showEmptyMessage).toBe(true);
    });

    it('shows the empty message when a search finds nothing', () => {
      expect(loaded([t('P')]).withSearch('zzz').showEmptyMessage).toBe(true);
    });

    it('shows the empty message when all tests are hidden from the user', () => {
      expect(loaded([t('P', {isPublic: false})]).showEmptyMessage).toBe(true);
    });
  });

  describe('setters', () => {
    it('starts loading and stops after refresh', () => {
      expect(TestsState.create().data.loading).toBe(true);
      expect(loaded([]).data.loading).toBe(false);
      expect(loaded([]).withLoading(true).data.loading).toBe(true);
    });

    it('sets canWrite', () => {
      expect(TestsState.create().withCanWrite(true).data.canWrite).toBe(true);
    });
  });
});
