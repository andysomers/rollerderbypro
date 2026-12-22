import {TestBed} from '@angular/core/testing';
import {Router} from '@angular/router';
import {of} from 'rxjs';
import {PlanningOfficialsComponent} from './planning-officials.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';

const officials = [
  {id: 1, derbyName: 'Quagga', pronouns: 'He/him', leagueName: 'Antwerp Roller Derby', cvUrl: '', notes: ''},
  {id: 2, derbyName: 'Denial', pronouns: '', leagueName: 'Rotterdam', cvUrl: '', notes: ''}
];

describe('PlanningOfficialsComponent', () => {
  it('lists the officials, filters them by name or league and opens one', () => {
    const router = {navigate: vi.fn()};
    let pageState = PageState.create({} as Router);
    TestBed.configureTestingModule({
      providers: [
        PlanningOfficialsComponent,
        {provide: PlanningService, useValue: {getOfficials: () => of(officials)}},
        {provide: NotificationService, useValue: {show: vi.fn()}},
        {provide: SessionService, useValue: {hasScope: () => of(true)}},
        {provide: PageService, useValue: {invoke: (fn: (p: PageState) => PageState) => (pageState = fn(pageState))}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningOfficialsComponent);
    comp.ngOnInit();
    expect(comp.filteredOfficials.length).toBe(2);
    comp.query = 'rotter';
    expect(comp.filteredOfficials.map(o => o.derbyName)).toEqual(['Denial']);
    comp.goToOfficial(1);
    expect(router.navigate).toHaveBeenCalledWith(['/planning/officials', 1]);
    pageState.data.allActions.find(a => a.text === 'New Official')!.onClick!();
    expect(router.navigate).toHaveBeenCalledWith(['/planning/officials', 'new']);
  });
});
