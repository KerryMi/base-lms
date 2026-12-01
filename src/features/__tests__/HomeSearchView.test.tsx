import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HomeSearchView } from '../knowledge/HomeSearchView';
import { Article, ClientId, ClientInfo } from '../../types/knowledge';
import { searchKnowledgeBase } from '../../utils/knowledgeSearch';

const clients: ClientInfo[] = [
  { id: 'all', name: 'Все общие регламенты', shortDesc: 'Базовые' },
  { id: 'c1', name: 'Клиент Альфа', shortDesc: 'Ритейл' },
  { id: 'c2', name: 'Клиент Бета', shortDesc: 'Логистика' },
];

const articles: Article[] = [
  {
    id: 'a-gen',
    title: 'Общий регламент смены',
    clientId: 'all',
    category: 'Смены',
    summary: 'Базовый процесс закрытия смены',
    keywords: ['смена'],
    updatedAt: '01.11.2026',
    blocks: [{ id: 'b1', type: 'text', content: 'Проверьте закрытие смены.' }],
  },
  {
    id: 'a-c1',
    title: 'VPN доступ Альфа',
    clientId: 'c1',
    category: 'Доступы',
    summary: 'Инструкция по VPN для Альфа',
    keywords: ['vpn'],
    updatedAt: '02.11.2026',
    blocks: [{ id: 'b2', type: 'text', content: 'Шлюз Альфа.' }],
  },
  {
    id: 'a-c2',
    title: 'Секрет клиента Бета',
    clientId: 'c2',
    category: 'Отчёты',
    summary: 'Только для Бета',
    keywords: ['секрет'],
    updatedAt: '03.11.2026',
    blocks: [{ id: 'b3', type: 'text', content: 'Конфиденциально Бета.' }],
  },
];

function HomeSearchHarness({
  selectedClientId,
  initialArticles,
  canEdit,
}: {
  selectedClientId: ClientId;
  initialArticles: Article[];
  canEdit: boolean;
}) {
  const [query, setQuery] = useState('');
  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? clients[0];
  const searchResult = searchKnowledgeBase(query, selectedClientId, initialArticles, clients);

  return (
    <HomeSearchView
      query={query}
      onQueryChange={setQuery}
      clients={clients}
      selectedClient={selectedClient}
      selectedClientId={selectedClientId}
      searchResult={searchResult}
      topFrequentArticles={initialArticles.slice(0, 1)}
      articles={initialArticles}
      canEdit={canEdit}
      onSelectArticle={vi.fn()}
      onOpenNewArticle={vi.fn()}
    />
  );
}

describe('HomeSearchView', () => {
  it('renders clean empty state without seed articles and enforces role permissions', () => {
    const { rerender } = render(
      <HomeSearchHarness selectedClientId="all" initialArticles={[]} canEdit={false} />
    );

    expect(screen.getByText('База знаний пока пуста')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Создать первую статью/i })).toBeNull();

    rerender(<HomeSearchHarness selectedClientId="all" initialArticles={[]} canEdit={true} />);
    expect(screen.getByRole('button', { name: /Создать первую статью/i })).toBeInTheDocument();
  });

  it('filters search results within selected client scope and prevents cross-client leakage', () => {
    render(
      <HomeSearchHarness selectedClientId="c1" initialArticles={articles} canEdit={true} />
    );

    const searchInput = screen.getByLabelText('Поиск по базе знаний');
    fireEvent.change(searchInput, { target: { value: 'VPN' } });

    expect(screen.getByText('Результаты поиска (1)')).toBeInTheDocument();
    expect(screen.getByText(/доступ Альфа/i)).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'Бета' } });
    expect(screen.getByText('Результаты поиска (0)')).toBeInTheDocument();
    expect(screen.queryByText(/Секрет клиента Бета/i)).toBeNull();

    // Reset button clears query
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить запрос' }));
    expect(searchInput).toHaveValue('');
    expect(screen.getByText('Регламенты клиента: Клиент Альфа')).toBeInTheDocument();
    expect(screen.getByText('Общие регламенты')).toBeInTheDocument();
  });

  it('triggers article selection, zero-match creation, and quick scenarios when provided', () => {
    const onSelectArticle = vi.fn();
    const onOpenNewArticle = vi.fn();
    const result = searchKnowledgeBase('неизвестныйзапрос', 'all', articles, clients);

    const { rerender } = render(
      <HomeSearchView
        query="неизвестныйзапрос"
        onQueryChange={vi.fn()}
        focusTrigger={1}
        clients={clients}
        selectedClient={clients[0]}
        selectedClientId="all"
        searchResult={result}
        topFrequentArticles={[]}
        articles={articles}
        canEdit={true}
        onSelectArticle={onSelectArticle}
        onOpenNewArticle={onOpenNewArticle}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Создать статью' }));
    expect(onOpenNewArticle).toHaveBeenCalledTimes(1);

    rerender(
      <HomeSearchView
        query=""
        onQueryChange={vi.fn()}
        clients={clients}
        selectedClient={clients[1]}
        selectedClientId="c1"
        searchResult={{ query: '', matches: [] }}
        topFrequentArticles={[articles[0]]}
        scenarios={[
          {
            id: 'sc-1',
            title: 'Быстрый сценарий VPN',
            subtitle: 'Переход к настройке',
            category: 'Доступы',
            targetGeneralId: 'a-gen',
            clientOverrides: { c1: 'a-c1' },
          },
        ]}
        articles={articles}
        canEdit={true}
        onSelectArticle={onSelectArticle}
        onOpenNewArticle={onOpenNewArticle}
      />
    );

    fireEvent.click(screen.getByText('Быстрый сценарий VPN'));
    expect(onSelectArticle).toHaveBeenCalledWith(articles[1]);

    fireEvent.click(screen.getByRole('button', { name: articles[0].title }));
    expect(onSelectArticle).toHaveBeenCalledWith(articles[0]);
  });
});
