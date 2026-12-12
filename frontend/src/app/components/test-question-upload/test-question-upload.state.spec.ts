import {TestQuestionUploadState} from './test-question-upload.state';
import {Action} from '../../models/action';

describe('TestQuestionUploadState', () => {
  function q(text: string): any {
    return {id: 1, testId: 7, question: text, answers: [{text: 'a', isCorrect: true}]};
  }

  function loaded(existing: any[] = [], actions: Action[] = [Action.EDIT]): TestQuestionUploadState {
    return TestQuestionUploadState.create().refresh({id: 7} as any, existing, actions);
  }

  describe('parsing the text', () => {
    it('parses a question with one correct and one wrong answer', () => {
      const s = loaded().withText('Capital of France?;correct:Paris;Rome');
      expect(s.data.candidates).toEqual([{
        id: undefined,
        testId: 7,
        question: 'Capital of France?',
        answers: [{text: 'Paris', isCorrect: true}, {text: 'Rome', isCorrect: false}],
      }]);
      expect(s.data.textError).toBeUndefined();
      expect(s.data.textInfo).toBeUndefined();
      expect(s.data.dirty).toBe(true);
      expect(s.canSave).toBe(true);
    });

    it('allows several correct answers', () => {
      const s = loaded().withText('Primes?;correct:2;correct:3;4');
      expect(s.data.candidates[0].answers!.map(a => a.isCorrect)).toEqual([true, true, false]);
    });

    it('parses several lines and trims whitespace around parts and lines', () => {
      const s = loaded().withText('  one ; correct:yes ; no  \n\n two;correct:a;b\n');
      expect(s.data.candidates.map(c => c.question)).toEqual(['one', 'two']);
      expect(s.data.candidates[0].answers).toEqual([{text: 'yes', isCorrect: true}, {text: 'no', isCorrect: false}]);
    });

    it('has no candidates and no error for empty text', () => {
      const s = loaded().withText('');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.textError).toBeUndefined();
      expect(s.data.dirty).toBe(false);
      expect(s.canSave).toBe(false);
    });

    it('has no candidates when no test is loaded', () => {
      const s = TestQuestionUploadState.create().withText('Q?;correct:a;b');
      expect(s.data.candidates).toEqual([]);
    });
  });

  describe('invalid lines', () => {
    it('reports lines without any answer', () => {
      const s = loaded().withText('Only a question');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.textError).toBe('Incomplete or faulty questions found on lines: 1');
      expect(s.canSave).toBe(false);
    });

    it('reports lines with an empty part', () => {
      const s = loaded().withText('Q?;correct:a;;b\n;correct:a;b\nQ2?;correct:a;  ');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.textError).toBe('Incomplete or faulty questions found on lines: 1, 2, 3');
    });

    it('reports questions without a correct answer', () => {
      const s = loaded().withText('Q?;a;b');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.textError).toBe('Incomplete or faulty questions found on lines: 1');
    });

    it('still keeps the valid lines but cannot be saved while there are faulty lines', () => {
      const s = loaded().withText('Good?;correct:a;b\nbad line\nAlso good?;a;correct:b');
      expect(s.data.candidates.map(c => c.question)).toEqual(['Good?', 'Also good?']);
      expect(s.data.textError).toBe('Incomplete or faulty questions found on lines: 2');
      expect(s.data.dirty).toBe(true);
      expect(s.canSave).toBe(false);
    });

    it('numbers lines counting skipped empty lines', () => {
      const s = loaded().withText('Good?;correct:a;b\n\n\nbad');
      expect(s.data.textError).toBe('Incomplete or faulty questions found on lines: 4');
    });

    it('clears the error once the text is fixed', () => {
      const s = loaded().withText('bad').withText('Good?;correct:a;b');
      expect(s.data.textError).toBeUndefined();
      expect(s.canSave).toBe(true);
    });
  });

  describe('duplicates', () => {
    it('skips questions that already exist, ignoring case, and says which lines', () => {
      const s = loaded([q('Capital of France?')]).withText('capital of FRANCE?;correct:Paris;Rome\nNew?;correct:a;b');
      expect(s.data.candidates.map(c => c.question)).toEqual(['New?']);
      expect(s.data.textInfo).toBe('Skipped duplicate questions found on lines: 1');
      expect(s.data.textError).toBeUndefined();
    });

    it('skips a question repeated within the text', () => {
      const s = loaded().withText('Same?;correct:a;b\nsame?;correct:c;d\nOther?;correct:e;f\nSAME?;correct:g;h');
      expect(s.data.candidates.map(c => c.question)).toEqual(['Same?', 'Other?']);
      expect(s.data.candidates[0].answers![0].text).toBe('a');
      expect(s.data.textInfo).toBe('Skipped duplicate questions found on lines: 2, 4');
    });

    it('is not dirty when every line is a duplicate', () => {
      const s = loaded([q('Dup?')]).withText('Dup?;correct:a;b');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.dirty).toBe(false);
      expect(s.canSave).toBe(false);
      expect(s.data.textInfo).toBe('Skipped duplicate questions found on lines: 1');
    });
  });

  describe('permissions', () => {
    it('can edit only with the edit action and while not uploading', () => {
      expect(loaded([], [Action.READ]).canEdit).toBe(false);
      expect(loaded([], [Action.EDIT]).canEdit).toBe(true);
      expect(loaded([], [Action.EDIT]).withIsUploading(true).canEdit).toBe(false);
    });

    it('cannot save without edit permission', () => {
      expect(loaded([], [Action.READ]).withText('Q?;correct:a;b').canSave).toBe(false);
    });

    it('cannot save while uploading', () => {
      expect(loaded().withText('Q?;correct:a;b').withIsUploading(true).canSave).toBe(false);
    });
  });

  describe('after uploading a candidate', () => {
    it('moves the candidate to the sorted question list and marks dirty', () => {
      const s = loaded([q('Zebra?')]).withText('Apple?;correct:a;b\nMango?;correct:a;b');
      const [apple, mango] = s.data.candidates;
      const saved: any = {...q('Apple?'), id: 11};
      const after = s.withCandidateUploaded(apple, saved);
      expect(after.data.candidates).toEqual([mango]);
      expect(after.data.questions.map(x => x.question)).toEqual(['Apple?', 'Zebra?']);
      expect(after.data.dirty).toBe(true);
    });
  });

  describe('refresh and accessors', () => {
    it('resets text, candidates and flags', () => {
      const s = loaded().withText('Q?;correct:a;b').withIsUploading(true).refresh({id: 7} as any, [q('X')], [Action.EDIT]);
      expect(s.data.text).toBe('');
      expect(s.data.candidates).toEqual([]);
      expect(s.data.dirty).toBe(false);
      expect(s.data.isUploading).toBe(false);
      expect(s.data.loading).toBe(false);
    });

    it('returns the answers of a candidate and of an existing question', () => {
      const s = loaded([q('Existing')]).withText('New?;correct:a;b');
      expect(s.candidateAnswers(0).map(a => a.text)).toEqual(['a', 'b']);
      expect(s.questionAnswers(0).map(a => a.text)).toEqual(['a']);
    });

    it('sets loading and query id', () => {
      const s = TestQuestionUploadState.create().withLoading(false).withQueryId(3);
      expect(s.data.loading).toBe(false);
      expect(s.data.testId).toBe(3);
    });
  });
});
