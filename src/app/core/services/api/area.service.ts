import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiResult, AreaDetail, AreaInput, AreaNode, ArchivedArea, TaskSummary } from '../../models';

/** Ámbitos y elementos - /api/areas (specs/ambitos, ambitos-y-tareas design.md D6). */
@Injectable({ providedIn: 'root' })
export class AreaService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/areas`;

  /** Lista plana de elementos no archivados con los contadores de su subárbol. */
  tree(): Observable<AreaNode[]> {
    return this.http.get<ApiResult<AreaNode[]>>(`${this.apiUrl}/tree`).pipe(map((res) => res.value.map(withParent)));
  }

  archived(): Observable<ArchivedArea[]> {
    return this.http.get<ApiResult<ArchivedArea[]>>(`${this.apiUrl}/archived`).pipe(map((res) => res.value));
  }

  get(id: string): Observable<AreaDetail> {
    return this.http
      .get<ApiResult<AreaDetail>>(`${this.apiUrl}/${id}`)
      .pipe(map(({ value }) => ({ ...withParent(value), children: (value.children ?? []).map(withParent) })));
  }

  create(input: AreaInput): Observable<string> {
    return this.http.post<ApiResult<string>>(this.apiUrl, input).pipe(map((res) => res.value));
  }

  /** El padre no cambia aquí: para eso está move(). */
  update(id: string, input: AreaInput): Observable<void> {
    return this.http.put<ApiResult>(`${this.apiUrl}/${id}`, input).pipe(map(() => undefined));
  }

  /** `parentId` null lo convierte en ámbito. */
  move(id: string, parentId: string | null): Observable<void> {
    return this.http.post<ApiResult>(`${this.apiUrl}/${id}/move`, { parentId }).pipe(map(() => undefined));
  }

  /** El nuevo orden de todos los hijos no archivados de `parentId`, o de los ámbitos con null. */
  reorder(parentId: string | null, areaIds: string[]): Observable<void> {
    const url = parentId ? `${this.apiUrl}/${parentId}/children/order` : `${this.apiUrl}/order`;
    return this.http.put<ApiResult>(url, { areaIds }).pipe(map(() => undefined));
  }

  archive(id: string): Observable<void> {
    return this.http.post<ApiResult>(`${this.apiUrl}/${id}/archive`, null).pipe(map(() => undefined));
  }

  restore(id: string): Observable<void> {
    return this.http.post<ApiResult>(`${this.apiUrl}/${id}/restore`, null).pipe(map(() => undefined));
  }

  /** Solo un elemento vacío; si no, el servidor responde 400 sugiriendo archivarlo. */
  delete(id: string): Observable<void> {
    return this.http.delete<ApiResult>(`${this.apiUrl}/${id}`).pipe(map(() => undefined));
  }

  tasks(id: string, includeDescendants = false): Observable<TaskSummary[]> {
    const params = includeDescendants ? { includeDescendants: 'true' } : undefined;
    return this.http
      .get<ApiResult<TaskSummary[]>>(`${this.apiUrl}/${id}/tasks`, { params })
      .pipe(map((res) => res.value));
  }
}

/**
 * El servidor omite los campos nulos, así que un ámbito llega sin `parentId`. Se normaliza a null
 * aquí, porque el árbol agrupa por padre y busca las raíces con null (undefined !== null).
 */
function withParent<T extends { parentId?: string | null }>(area: T): T {
  return { ...area, parentId: area.parentId ?? null };
}
