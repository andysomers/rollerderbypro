import {ElementRef} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {PlanningOfficialPickerComponent} from './planning-official-picker.component';
import {PlanningService} from '../../services/planning.service';

describe('PlanningOfficialPickerComponent', () => {
  let service: any, comp: PlanningOfficialPickerComponent, picked: any;

  beforeEach(() => {
    service = {createOfficial: vi.fn().mockReturnValue(of({id: 9, derbyName: 'Newbie'}))};
    TestBed.configureTestingModule({providers: [
        PlanningOfficialPickerComponent,
        {provide: PlanningService, useValue: service},
        {provide: ElementRef, useValue: new ElementRef(document.createElement('div'))}
      ]});
    comp = TestBed.inject(PlanningOfficialPickerComponent);
    comp.eventId = 5;
    comp.officials = [{id: 1, derbyName: 'Quagga'} as never];
    picked = vi.fn();
    comp.picked.subscribe(picked);
  });

  it('shows the placeholder until someone is chosen, and passes on the choice', () => {
    expect(comp.render(undefined).text).toEqual(['Add official…']);
    expect(comp.render(comp.officials[0]).text).toEqual(['Quagga']);
    comp.onSelect(comp.officials[0]);
    expect(picked).toHaveBeenCalledWith(1);
  });

  it('adds someone by hand from a derby name and picks them', () => {
    comp.startAdding();
    comp.onName({target: {value: ' Newbie '}} as unknown as Event);
    comp.add();
    expect(service.createOfficial).toHaveBeenCalledWith(5, 'Newbie');
    expect(picked).toHaveBeenCalledWith(9);
    expect(comp.adding).toBe(false);
  });

  it('keeps the name open and says why when the official cannot be added', () => {
    service.createOfficial.mockReturnValue(throwError(() => ({error: {derbyName: ['An official with this derby name already exists']}})));
    comp.startAdding();
    comp.onName({target: {value: 'Quagga'}} as unknown as Event);
    comp.add();
    expect(comp.error).toBe('An official with this derby name already exists');
    expect(comp.adding).toBe(true);
    expect(picked).not.toHaveBeenCalled();
  });
});
