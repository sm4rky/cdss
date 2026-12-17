import axios from 'axios';

export const apiClient = axios.create({
    baseURL: import.meta.env?.VITE_API_BASE_URL || '/api/v1',
    timeout: 10_000,
    headers: { Accept: 'application/json' },
    adapter: 'fetch',
    withCredentials: false,
    fetchOptions: { cache: 'no-store', redirect: 'error' },
});

export function getApiStatus(error: unknown): number | undefined {
    return axios.isAxiosError(error) ? error.response?.status : undefined;
}
