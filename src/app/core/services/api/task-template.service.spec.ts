import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { offsetLabel, templateDueDate } from '../../models';
import { TaskTemplateService } from './task-template.service';

/** plantillas-de-tareas 2.1. */
describe('TaskTemplateService', () => {
  let service: TaskTemplateService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/task-templates`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TaskTemplateService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('completa los campos que la API omite', async () => {
    const list = firstValueFrom(service.list());
    http.expectOne(url).flush({ value: [{ id: 'v', name: 'Viaje', tasks: [{ title: 'Volar', priority: 'medium', checklist: [], offsetDays: 0 }, { title: 'Guía', priority: 'low' }] }] });

    expect((await list)[0].tasks).toEqual([
      { title: 'Volar', description: null, priority: 'medium', checklist: [], offsetDays: 0 },
      { title: 'Guía', description: null, priority: 'low', checklist: [], offsetDays: null },
    ]);
  });

  it('usa la plantilla con el elemento y la fecha, y devuelve cuántas tareas creó', async () => {
    const created = firstValueFrom(service.apply('v', 'lisboa', '2027-03-10'));
    const request = http.expectOne({ method: 'POST', url: `${url}/v/apply` });
    expect(request.request.body).toEqual({ areaId: 'lisboa', date: '2027-03-10' });
    request.flush({ value: { created: 3 } });
    expect(await created).toBe(3);
  });
});

describe('plazos de una plantilla', () => {
  it('suma los días cruzando meses, años y cambios de hora', () => {
    expect(templateDueDate('2027-03-10', -1)).toBe('2027-03-09');
    expect(templateDueDate('2027-03-10', 0)).toBe('2027-03-10');
    expect(templateDueDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(templateDueDate('2028-03-01', -1)).toBe('2028-02-29');
    // En España la hora cambia el 28 de marzo y el 31 de octubre de 2027.
    expect(templateDueDate('2027-03-27', 2)).toBe('2027-03-29');
    expect(templateDueDate('2027-10-30', 2)).toBe('2027-11-01');
    expect(templateDueDate('2027-03-10', null)).toBeNull();
  });

  it('se dicen en palabras', () => {
    expect([null, 0, -1, 1, -30, 2].map(offsetLabel)).toEqual([
      'Sin fecha', 'El mismo día', '1 día antes', '1 día después', '30 días antes', '2 días después',
    ]);
  });
});
