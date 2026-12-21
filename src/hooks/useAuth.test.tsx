import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './useAuth';

const mock = vi.hoisted(() => ({ callback: null as any, resolveSession: null as any, resolveProfile: null as any }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: {
    onAuthStateChange: (callback: any) => { mock.callback = callback; return { data: { subscription: { unsubscribe: () => {} } } }; },
    getSession: () => new Promise((resolve) => { mock.resolveSession = resolve; }),
  },
  rpc: () => new Promise((resolve) => { mock.resolveProfile = resolve; }),
  from: (table: string) => ({ select: () => ({ eq: () => table === 'user_roles' ? Promise.resolve({ data: [{ role: 'org_admin' }] }) : { single: () => Promise.resolve({ data: { full_name: 'Test admin' } }) } }) }),
} }));

function Probe() { const { loading, isInternal } = useAuth(); return <div>{loading ? 'Loading permissions' : isInternal ? 'Admin ready' : 'Not internal'}</div>; }
describe('dashboard permission hydration', () => {
  it('does not redirect before roles load when the same session arrives twice', async () => {
    render(<AuthProvider><Probe /></AuthProvider>);
    const session = { user: { id: 'test-user', email: 'test@example.com', user_metadata: {} } };
    await act(async () => { mock.resolveSession({ data: { session } }); });
    await act(async () => { await mock.callback('INITIAL_SESSION', session); });
    expect(screen.getByText('Loading permissions')).toBeInTheDocument();
    await act(async () => { mock.resolveProfile({ error: null }); });
    await waitFor(() => expect(screen.getByText('Admin ready')).toBeInTheDocument());
  });
});