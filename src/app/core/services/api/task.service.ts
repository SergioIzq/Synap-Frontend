import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  ApiResult,
  ChecklistView,
  TaskDetail,
  TaskInput,
  TaskStatus,
  TaskSearchResult,
  TaskStatusChange,
  TaskSummary,
} from '../../models';

/** Tareas y checklist - /api/tasks (specs/tareas, ambitos-y-tareas design.md D6 y D9). */
@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/tasks`;

  /** Tareas con fecha límite en [from, to], ambos «yyyy-MM-dd» y como mucho 62 días. */
  byDueDate(from: string, to: string): Observable<TaskSummary[]> {
    return this.http
      .get<ApiResult<TaskSummary[]>>(this.apiUrl, { params: { dueFrom: from, dueTo: to } })
      .pipe(map((res) => res.value));
  }

  /**
   * Las tareas cuyo título o descripción contienen el texto, sin distinguir mayúsculas ni acentos
   * (busqueda-global D2). Con menos de dos caracteres el servidor devuelve una lista vacía.
   */
  search(q: string): Observable<TaskSearchResult[]> {
    return this.http
      .get<ApiResult<TaskSearchResult[]>>(`${this.apiUrl}/search`, { params: { q } })
      .pipe(map((res) => res.value));
  }

  get(id: string): Observable<TaskDetail> {
    return this.http.get<ApiResult<TaskDetail>>(`${this.apiUrl}/${id}`).pipe(map((res) => res.value));
  }

  create(areaId: string, input: TaskInput): Observable<string> {
    return this.http.post<ApiResult<string>>(this.apiUrl, { areaId, ...input }).pipe(map((res) => res.value));
  }

  update(id: string, input: TaskInput): Observable<TaskStatusChange> {
    return this.http.put<ApiResult<TaskStatusChange>>(`${this.apiUrl}/${id}`, input).pipe(map((res) => res.value));
  }

  /** Solo el estado; al pasar a «hecha» el servidor cancela sus recordatorios pendientes. */
  setStatus(id: string, status: TaskStatus): Observable<TaskStatusChange> {
    return this.http
      .patch<ApiResult<TaskStatusChange>>(`${this.apiUrl}/${id}/status`, { status })
      .pipe(map((res) => res.value));
  }

  move(id: string, areaId: string): Observable<void> {
    return this.http.post<ApiResult>(`${this.apiUrl}/${id}/move`, { areaId }).pipe(map(() => undefined));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  // ---- Checklist ----

  addItem(id: string, text: string): Observable<ChecklistView> {
    return this.http.post<ApiResult<ChecklistView>>(`${this.apiUrl}/${id}/checklist`, { text }).pipe(map((res) => res.value));
  }

  /** Cambia el texto, la marca o ambos; lo que no se envía queda igual. */
  updateItem(id: string, itemId: string, patch: { text?: string; done?: boolean }): Observable<ChecklistView> {
    return this.http
      .put<ApiResult<ChecklistView>>(`${this.apiUrl}/${id}/checklist/${itemId}`, patch)
      .pipe(map((res) => res.value));
  }

  deleteItem(id: string, itemId: string): Observable<ChecklistView> {
    return this.http
      .delete<ApiResult<ChecklistView>>(`${this.apiUrl}/${id}/checklist/${itemId}`)
      .pipe(map((res) => res.value));
  }

  /** El orden nuevo de todos los ítems; uno que falte o sobre se rechaza. */
  reorder(id: string, itemIds: string[]): Observable<ChecklistView> {
    return this.http
      .put<ApiResult<ChecklistView>>(`${this.apiUrl}/${id}/checklist/order`, { itemIds })
      .pipe(map((res) => res.value));
  }
}
