import {ComponentFixture, TestBed} from '@angular/core/testing';
import {NO_ERRORS_SCHEMA} from '@angular/core';
import {of} from 'rxjs';
import {StatsBookComponent} from './statsbook.component';
import {Jams2SkaterTileComponent} from '../jams2/jams2-skater-tile.component';
import {IconComponent} from '../icon/icon.component';
import {SvgService} from '../../services/svg.service';
import {StatsBookJam, StatsBookJamTeam} from '../../models/statsbook';

function team(overrides: Partial<StatsBookJamTeam> = {}): StatsBookJamTeam {
  return {score: 0, isStarPass: false, jammer: null, blockers: [], otherPenalties: [], ...overrides};
}

function jam(period: number, jamNumber: number, overrides: Partial<StatsBookJam> = {}): StatsBookJam {
  return {period, jamNumber, lead: null, team1: team(), team2: team(), ...overrides};
}

describe('StatsBookComponent', () => {
  let fixture: ComponentFixture<StatsBookComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [StatsBookComponent, Jams2SkaterTileComponent, IconComponent],
      providers: [{provide: SvgService, useValue: {oneByName: () => of('')}}],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(StatsBookComponent);
    element = fixture.nativeElement;
  });

  function show(...jams: StatsBookJam[]): void {
    fixture.componentRef.setInput('teamNames', ['One Love', 'Duchesses']);
    fixture.componentRef.setInput('jams', jams);
    fixture.detectChanges();
  }

  function text(selector: string, parent: Element = element): string[] {
    return Array.from(parent.querySelectorAll(selector)).map(found => found.textContent!.trim());
  }

  function click(selector: string, label: string): void {
    const button = Array.from(element.querySelectorAll<HTMLButtonElement>(selector))
      .find(candidate => candidate.textContent!.trim() === label)!;
    button.click();
    fixture.detectChanges();
  }

  it('shows the line-up by derby number, with penalty codes separated by dashes', () => {
    show(jam(1, 1, {
      team1: team({
        jammer: {derbyNumber: '1', derbyName: 'Jammer', penalties: []},
        blockers: [
          {derbyNumber: '02', derbyName: 'Pivot', penalties: [], isPivot: true},
          {derbyNumber: '3', derbyName: 'Blocker', penalties: ['B', 'X', 'P'], isPivot: false},
        ],
      }),
    }));

    const lineup = element.querySelector('.statsbook-lineup')!;
    expect(text('.skater-tile-number', lineup)).toEqual(['02', '3']);
    expect(text('.skater-tile-placeholder', lineup)).toEqual(['—', '—']);
    expect(text('.skater-tile-penalty-count', lineup)).toEqual(['0', '3', '0', '0']);
    expect(text('.skater-tile-penalty-codes', lineup)).toEqual(['B - X - P']);
    expect(text('.jbar-tile1 .skater-tile-number')).toEqual(['1']);
  });

  it('shows scores, lead and star passes', () => {
    show(jam(1, 1, {lead: 2, team1: team({score: 4, isStarPass: true}), team2: team({score: 12})}));

    expect(text('.jbar-score-value')).toEqual(['4', '12']);
    expect(element.querySelector('.jbar-lead-group')!.getAttribute('aria-label')).toBe('Lead: Duchesses');
    const leads = Array.from(element.querySelectorAll('.statsbook-lead'));
    expect(leads.map(lead => lead.classList.contains('button-group-item-selected'))).toEqual([false, false, true]);
    expect(Array.from(element.querySelectorAll('.jbar-sp')).map(sp => sp.classList.contains('button-primary')))
      .toEqual([true, false]);
  });

  it('can tell no lead from unknown lead', () => {
    show(jam(1, 1, {lead: 0}));
    const selected = () => element.querySelectorAll('.statsbook-lead.button-group-item-selected').length;
    expect(selected()).toBe(1);
    show(jam(1, 1));
    expect(selected()).toBe(0);
  });

  it('is read-only', () => {
    show(jam(1, 1, {team1: team({jammer: {derbyNumber: '1', derbyName: '', penalties: ['B']}})}), jam(1, 2));

    const enabled = Array.from(element.querySelectorAll<HTMLButtonElement>('.jams2-editor button'))
      .filter(button => !button.disabled);
    expect(enabled.map(button => button.textContent!.trim())).toEqual(['Next Jam']);
  });

  it('starts at the first jam and steps through both periods', () => {
    show(jam(1, 1), jam(1, 2), jam(2, 1));
    const selected = () => [text('.button-group-item-selected', element.querySelector('.jams2-rail')!),
      text('.jams2-rail-item-selected .jams2-rail-item-number')];
    expect(selected()).toEqual([['P1'], ['1']]);

    click('.jams2-navigation-button', 'Next Jam');
    click('.jams2-navigation-button', 'Next Jam');
    expect(selected()).toEqual([['P2'], ['1']]);
    expect(fixture.componentInstance.nextJam).toBeUndefined();

    click('.jams2-navigation-button', 'Previous Jam');
    expect(selected()).toEqual([['P1'], ['2']]);
  });

  it('browses the other period without leaving the jam', () => {
    show(jam(1, 1), jam(2, 1), jam(2, 2));
    click('.jams2-rail-periods button', 'P2');
    expect(text('.jams2-rail-item-number')).toEqual(['1', '2']);
    expect(fixture.componentInstance.selected!.period).toBe(1);
  });

  it('shows penalties of skaters who are not in the line-up', () => {
    show(jam(1, 1, {team2: team({otherPenalties: [{derbyNumber: '7', derbyName: '', penalties: ['C', 'M']}]})}));
    expect(text('.statsbook-other')).toEqual(['', 'Penalties outside the line-up: 7 (C - M)']);
  });
});
