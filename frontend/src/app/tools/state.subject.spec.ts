import {StateSubject} from './state.subject';

describe('StateSubject', () => {
  interface S {list: number[]; name: string}
  let subject: StateSubject<S>;

  beforeEach(() => {
    subject = new StateSubject<S>({list: [1], name: 'a'});
  });

  it('starts with the initial state', () => {
    expect(subject.getValue()).toEqual({list: [1], name: 'a'});
  });

  describe('invoke', () => {
    it('publishes a changed state', () => {
      const seen: S[] = [];
      subject.subscribe(s => seen.push(s));

      subject.invoke(s => ({...s, name: 'b'}));

      expect(seen.map(s => s.name)).toEqual(['a', 'b']);
      expect(subject.getValue().name).toBe('b');
    });

    it('does not emit when the reducer returns a deeply equal copy', () => {
      const seen: S[] = [];
      subject.subscribe(s => seen.push(s));
      const before = subject.getValue();

      subject.invoke(s => ({list: [...s.list], name: s.name}));

      expect(seen).toHaveLength(1);
      expect(subject.getValue()).toBe(before);
    });

    it('emits when only a nested value differs', () => {
      const seen: S[] = [];
      subject.subscribe(s => seen.push(s));
      subject.invoke(s => ({...s, list: [1, 2]}));
      expect(seen).toHaveLength(2);
    });
  });

  describe('get', () => {
    it('emits the mapped value and only again when it changes deeply', () => {
      const lists: number[][] = [];
      subject.get(s => s.list).subscribe(l => lists.push(l));

      subject.invoke(s => ({...s, name: 'b'}));          // list untouched
      subject.invoke(s => ({...s, list: [1]}));          // equal list
      subject.invoke(s => ({...s, list: [1, 2]}));       // changed

      expect(lists).toEqual([[1], [1, 2]]);
    });
  });
});
