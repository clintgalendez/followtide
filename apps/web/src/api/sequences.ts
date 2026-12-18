import type {
  EnrollmentResult,
  MessageListItem,
  MessageListQuery,
  Page,
  Sequence,
  SequenceStatus,
  Stats,
} from '@followtide/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, queryString } from './client.ts';
import { leadKeys } from './leads.ts';

/** The body of POST /api/sequences, as the builder sends it. */
export interface SequenceDraft {
  name: string;
  sendWindow: { days: number[]; startMinute: number; endMinute: number };
  steps: (
    | { channel: 'email'; delayMinutes: number; subject: string; body: string }
    | { channel: 'sms'; delayMinutes: number; body: string }
  )[];
}

export const sequenceKeys = {
  all: ['sequences'] as const,
  list: (status?: SequenceStatus) => ['sequences', 'list', status ?? 'all'] as const,
  detail: (id: string) => ['sequences', 'detail', id] as const,
};

export function useSequences(status?: SequenceStatus) {
  return useQuery({
    queryKey: sequenceKeys.list(status),
    queryFn: () => api.get<Sequence[]>(`/api/sequences${queryString({ status })}`),
  });
}

export function useSequence(id: string) {
  return useQuery({
    queryKey: sequenceKeys.detail(id),
    queryFn: () => api.get<Sequence>(`/api/sequences/${id}`),
  });
}

export function useCreateSequence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (draft: SequenceDraft) => api.post<Sequence>('/api/sequences', draft),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sequenceKeys.all }),
  });
}

export function useArchiveSequence(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.patch<Sequence>(`/api/sequences/${id}`, { status: 'archived' }),
    // Archiving stops enrolments and cancels messages, which shows on leads and the log too.
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useEnroll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ sequenceId, leadIds }: { sequenceId: string; leadIds: string[] }) =>
      api.post<EnrollmentResult>(`/api/sequences/${sequenceId}/enrollments`, { leadIds }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sequenceKeys.all });
      await queryClient.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}

export function useMessages(params: Partial<MessageListQuery>) {
  return useQuery({
    queryKey: ['messages', params],
    queryFn: () => api.get<Page<MessageListItem>>(`/api/messages${queryString({ ...params })}`),
    placeholderData: keepPreviousData,
  });
}

export function useStats() {
  return useQuery({ queryKey: ['stats'], queryFn: () => api.get<Stats>('/api/stats') });
}
