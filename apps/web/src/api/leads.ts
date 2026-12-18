import type {
  ImportResult,
  Lead,
  LeadDetail,
  LeadInput,
  LeadStatus,
  LeadUpdate,
  Page,
} from '@followtide/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, queryString } from './client.ts';

export interface LeadListParams {
  q?: string;
  status?: LeadStatus;
  tag?: string;
  page: number;
}

export const leadKeys = {
  all: ['leads'] as const,
  list: (params: LeadListParams) => ['leads', 'list', params] as const,
  detail: (id: string) => ['leads', 'detail', id] as const,
};

export function useLeads(params: LeadListParams) {
  return useQuery({
    queryKey: leadKeys.list(params),
    queryFn: () => api.get<Page<Lead>>(`/api/leads${queryString({ ...params })}`),
    placeholderData: keepPreviousData,
  });
}

export function useLead(id: string) {
  return useQuery({
    queryKey: leadKeys.detail(id),
    queryFn: () => api.get<LeadDetail>(`/api/leads/${id}`),
  });
}

export function useCreateLead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<LeadInput>) => api.post<Lead>('/api/leads', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useUpdateLead(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: LeadUpdate) => api.patch<Lead>(`/api/leads/${id}`, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useImportLeads() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { csv: string; dryRun: boolean }) =>
      api.post<ImportResult>('/api/leads/import', body),
    onSuccess: (result) => {
      if (!result.dryRun) return queryClient.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}
