import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import GettingStarted from '../components/GettingStarted';

const { data } = vi.hoisted(() => ({ data: { properties: [], documents: [] } }));
vi.mock('../context/DataContext', () => ({ useData: () => data }));

it('guides an empty account, links to its first apartment, and disappears after setup', () => {
    const show = () => <MemoryRouter><GettingStarted /></MemoryRouter>;
    const view = render(show());
    expect(screen.getByRole('link', { name: 'Wohnung anlegen' })).toHaveAttribute('href', '/properties');
    expect(screen.queryByRole('link', { name: 'Zur Vermietung' })).not.toBeInTheDocument();
    data.properties = [{ id: 'p1', name: 'Wohnung' }];
    view.rerender(show());
    expect(screen.getByRole('link', { name: 'Unterlagen hinzufügen' })).toHaveAttribute('href', '/properties/p1?tab=files');
    expect(screen.getByRole('link', { name: 'Zur Vermietung' })).toHaveAttribute('href', '/properties/p1?tab=rental');
    data.documents = [{ id: 'd1' }];
    view.rerender(show());
    expect(screen.queryByRole('heading', { name: 'Richte deine Verwaltung ein.' })).not.toBeInTheDocument();
});
