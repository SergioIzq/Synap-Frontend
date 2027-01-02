import { FocusSession } from '../models';

/** Un pomodoro de prueba, recién empezado en «Cálculo» con la tarea «Práctica 2». */
export const focusSession = (over: Partial<FocusSession> = {}): FocusSession => ({
  id: 's1', status: 'running', startedAt: new Date().toISOString(), plannedMinutes: 25, remainingSeconds: 1500,
  areaId: 'calculo', areaName: 'Cálculo', areaColor: 'blue', taskId: 't1', taskTitle: 'Práctica 2', ...over,
});
