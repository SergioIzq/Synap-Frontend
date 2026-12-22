import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, TaskTemplate, TaskTemplateInput } from '../../models';

/** /api/task-templates (specs/plantillas-tareas). La API omite los campos nulos: aquí se completan. */
@Injectable({ providedIn: 'root' })
export class TaskTemplateService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/task-templates`;

  list(): Observable<TaskTemplate[]> {
    return this.http.get<ApiResult<TaskTemplate[]>>(this.apiUrl).pipe(
      map(({ value }) =>
        value.map((template) => ({
          ...template,
          tasks: template.tasks.map((task) => ({
            ...task,
            description: task.description ?? null,
            checklist: task.checklist ?? [],
            offsetDays: task.offsetDays ?? null,
          })),
        })),
      ),
    );
  }

  create(input: TaskTemplateInput): Observable<void> {
    return this.http.post<ApiResult>(this.apiUrl, input).pipe(map(() => undefined));
  }

  update(id: string, input: TaskTemplateInput): Observable<void> {
    return this.http.put<ApiResult>(`${this.apiUrl}/${id}`, input).pipe(map(() => undefined));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  /** Crea en el elemento todas las tareas de la plantilla y devuelve cuántas. */
  apply(id: string, areaId: string, date: string): Observable<number> {
    return this.http
      .post<ApiResult<{ created: number }>>(`${this.apiUrl}/${id}/apply`, { areaId, date })
      .pipe(map(({ value }) => value.created));
  }
}
