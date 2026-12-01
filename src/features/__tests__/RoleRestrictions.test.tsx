import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArticleView } from '../knowledge/ArticleView';
import { FolderView } from '../knowledge/FolderView';
import { Sidebar } from '../knowledge/Sidebar';
import { Article, ClientInfo, NavigationTreeData } from '../../types/knowledge';

const clients: ClientInfo[] = [
  { id: 'all', name: 'Все общие регламенты', shortDesc: 'Базовые' },
  { id: 'c1', name: 'Клиент Альфа', shortDesc: 'Ритейл' },
];

const sampleArticle: Article = {
  id: 'art-1',
  title: 'Проверка табеля',
  clientId: 'c1',
  category: 'Табель',
  summary: 'Краткая сводка по проверке',
  keywords: ['табель', 'смена'],
  updatedAt: '12.11.2026',
  versionNumber: 2,
  lastEditedAt: '12.11.2026, 14:00',
  lastEditedBy: '@editor',
  versions: [
    {
      id: 'v1',
      versionNumber: 1,
      savedAt: '10.11.2026, 10:00',
      author: '@owner',
      snapshot: {
        title: 'Проверка табеля',
        clientId: 'c1',
        category: 'Табель',
        summary: 'Краткая сводка',
        keywords: ['табель'],
        blocks: [],
      },
    },
  ],
  blocks: [
    { id: 'b-warn', type: 'warning', tone: 'amber', title: 'Важно', content: 'SLA 15 минут' },
    {
      id: 'b-chk',
      type: 'checklist',
      title: 'Чек-лист',
      steps: [{ id: 's1', text: 'Сверить данные' }],
    },
    { id: 'b-tpl', type: 'reply_template', title: 'Шаблон ответа', content: 'Всё проверено' },
  ],
};

describe('Role restrictions across Sidebar, FolderView, and ArticleView', () => {
  it('shows clean empty directories prompt in Sidebar and restricts creation/edit controls by role', () => {
    const emptyTree: NavigationTreeData = { generalGroups: [], clientGroups: [] };
    const onCreateFolder = vi.fn();
    const onSelectClient = vi.fn();

    const { rerender } = render(
      <Sidebar
        tree={emptyTree}
        clients={clients}
        selectedClientId="c1"
        selectedClientName="Клиент Альфа"
        canEdit={false}
        activeArticleId={null}
        activeFolder={null}
        isHomeActive={true}
        onSelectClient={onSelectClient}
        onAddClient={vi.fn()}
        onEditClient={vi.fn()}
        onDeleteClient={vi.fn()}
        onSelectArticle={vi.fn()}
        onSelectFolder={vi.fn()}
        onNavigateHome={vi.fn()}
        onCreateFolder={onCreateFolder}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onCreateArticleInFolder={vi.fn()}
      />
    );

    expect(screen.getAllByText('Директорий пока нет')).toHaveLength(2);
    expect(screen.queryByLabelText('Создать директорию клиента')).toBeNull();

    // Test ClientSelector inside Sidebar
    fireEvent.click(screen.getByRole('button', { name: /Выбрать клиента:/i }));
    fireEvent.click(screen.getByRole('option', { name: /Все общие регламенты/i }));
    expect(onSelectClient).toHaveBeenCalledWith('all');

    // Folders start collapsed when activeArticleId and activeFolder are null
    rerender(
      <Sidebar
        tree={{
          clientGroups: [{ category: 'Табель', articles: [sampleArticle] }],
          generalGroups: [],
        }}
        clients={clients}
        selectedClientId="c1"
        selectedClientName="Клиент Альфа"
        canEdit={true}
        activeArticleId={null}
        activeFolder={null}
        isHomeActive={true}
        onSelectClient={onSelectClient}
        onAddClient={vi.fn()}
        onEditClient={vi.fn()}
        onDeleteClient={vi.fn()}
        onSelectArticle={vi.fn()}
        onSelectFolder={vi.fn()}
        onNavigateHome={vi.fn()}
        onCreateFolder={onCreateFolder}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onCreateArticleInFolder={vi.fn()}
      />
    );

    expect(screen.queryByText('Проверка табеля')).toBeNull();
    expect(screen.getByLabelText('Развернуть папку Табель')).toBeInTheDocument();

    // Auto-expand when activeArticleId matches
    rerender(
      <Sidebar
        tree={{
          clientGroups: [{ category: 'Табель', articles: [sampleArticle] }],
          generalGroups: [],
        }}
        clients={clients}
        selectedClientId="c1"
        selectedClientName="Клиент Альфа"
        canEdit={true}
        activeArticleId="art-1"
        activeFolder={null}
        isHomeActive={false}
        onSelectClient={onSelectClient}
        onAddClient={vi.fn()}
        onEditClient={vi.fn()}
        onDeleteClient={vi.fn()}
        onSelectArticle={vi.fn()}
        onSelectFolder={vi.fn()}
        onNavigateHome={vi.fn()}
        onCreateFolder={onCreateFolder}
        onRenameFolder={vi.fn()}
        onDeleteFolder={vi.fn()}
        onCreateArticleInFolder={vi.fn()}
      />
    );
    expect(screen.getByText('Проверка табеля')).toBeInTheDocument();

    expect(
      screen.getByText('Директорий пока нет. Нажмите +, чтобы создать первую папку')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Создать директорию клиента'));
    const input = screen.getByLabelText('Название новой папки');
    fireEvent.change(input, { target: { value: 'Отчёты' } });
    fireEvent.submit(input.closest('form')!);
    expect(onCreateFolder).toHaveBeenCalledWith('c1', 'Отчёты');
  });

  it('hides article edit/move/history actions for readers and exposes them for editors', () => {
    const onMoveArticle = vi.fn();
    const onToggleStep = vi.fn();

    const { rerender } = render(
      <ArticleView
        article={sampleArticle}
        clients={clients}
        foldersByClient={{ all: ['Общее'], c1: ['Табель', 'Архив'] }}
        canEdit={false}
        checklistProgress={{}}
        onToggleStep={onToggleStep}
        onResetSteps={vi.fn()}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onNavigateFolder={vi.fn()}
        onEditArticle={vi.fn()}
        onOpenHistory={vi.fn()}
        onMoveArticle={onMoveArticle}
      />
    );

    expect(screen.queryByRole('button', { name: /Редактировать/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Перенести/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /История версий/i })).toBeNull();

    fireEvent.click(screen.getByText('Сверить данные'));
    expect(onToggleStep).toHaveBeenCalledWith('art-1:b-chk', 0, 1);

    rerender(
      <ArticleView
        article={sampleArticle}
        clients={clients}
        foldersByClient={{ all: ['Общее'], c1: ['Табель', 'Архив'] }}
        canEdit={true}
        checklistProgress={{}}
        onToggleStep={onToggleStep}
        onResetSteps={vi.fn()}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onNavigateFolder={vi.fn()}
        onEditArticle={vi.fn()}
        onOpenHistory={vi.fn()}
        onMoveArticle={onMoveArticle}
      />
    );

    expect(screen.getByRole('button', { name: /Редактировать/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /История версий/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Перенести/i }));
    const dialog = screen.getByRole('dialog', { name: 'Перенести статью' });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onMoveArticle).toHaveBeenCalledWith('art-1', 'c1', 'Табель');
  });

  it('renders FolderView and enforces editor creation button visibility', () => {
    const onCreate = vi.fn();
    const { rerender } = render(
      <FolderView
        clientId="c1"
        category="Табель"
        clients={clients}
        articles={[]}
        canEdit={false}
        onSelectArticle={vi.fn()}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onCreateArticleInFolder={onCreate}
      />
    );
    expect(screen.queryByRole('button', { name: /Создать статью/i })).toBeNull();

    rerender(
      <FolderView
        clientId="c1"
        category="Табель"
        clients={clients}
        articles={[sampleArticle]}
        canEdit={true}
        onSelectArticle={vi.fn()}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onCreateArticleInFolder={onCreate}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Создать статью в папке/i }));
    expect(onCreate).toHaveBeenCalledWith('c1', 'Табель');
  });

  it('supports Sidebar rename, collapse, delete, and ArticleView clipboard/reset interactions', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const onRenameFolder = vi.fn();
    const onDeleteFolder = vi.fn();
    const onSelectFolder = vi.fn();
    const onCreateArticleInFolder = vi.fn();
    const onResetSteps = vi.fn();

    render(
      <Sidebar
        tree={{
          clientGroups: [
            { category: 'Табель', articles: [sampleArticle] },
            { category: 'Пустая', articles: [] },
          ],
          generalGroups: [{ category: 'Общее', articles: [] }],
        }}
        clients={clients}
        selectedClientId="c1"
        selectedClientName="Клиент Альфа"
        canEdit={true}
        activeArticleId={null}
        activeFolder={{ clientId: 'c1', category: 'Табель' }}
        isHomeActive={false}
        isMobileOpen={true}
        onCloseMobile={vi.fn()}
        onSelectClient={vi.fn()}
        onAddClient={vi.fn()}
        onEditClient={vi.fn()}
        onDeleteClient={vi.fn()}
        onSelectArticle={vi.fn()}
        onSelectFolder={onSelectFolder}
        onNavigateHome={vi.fn()}
        onCreateFolder={vi.fn()}
        onRenameFolder={onRenameFolder}
        onDeleteFolder={onDeleteFolder}
        onCreateArticleInFolder={onCreateArticleInFolder}
      />
    );

    fireEvent.click(screen.getByLabelText('Открыть список статей папки Табель'));
    expect(onSelectFolder).toHaveBeenCalledWith({ clientId: 'c1', category: 'Табель' });

    fireEvent.click(screen.getByLabelText('Переименовать папку Табель'));
    const renameInput = screen.getByLabelText('Новое название папки Табель');
    fireEvent.change(renameInput, { target: { value: 'Табель v2' } });
    fireEvent.submit(renameInput.closest('form')!);
    expect(onRenameFolder).toHaveBeenCalledWith('c1', 'Табель', 'Табель v2');

    fireEvent.click(screen.getByLabelText('Удалить папку Табель'));
    expect(onDeleteFolder).toHaveBeenCalledWith('c1', 'Табель', 1);

    // activeFolder auto-expanded Табель; Пустая remains collapsed by default
    expect(screen.getByLabelText('Развернуть папку Пустая')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Свернуть папку Табель'));
    fireEvent.click(screen.getByLabelText('Развернуть папку Табель'));

    render(
      <ArticleView
        article={sampleArticle}
        clients={clients}
        foldersByClient={{ all: ['Общее'], c1: ['Табель', 'Архив'] }}
        canEdit={true}
        checklistProgress={{ 'art-1:b-chk': [true] }}
        onToggleStep={vi.fn()}
        onResetSteps={onResetSteps}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onNavigateFolder={vi.fn()}
        onEditArticle={vi.fn()}
        onOpenHistory={vi.fn()}
        onMoveArticle={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Копировать/i }));
    expect(writeText).toHaveBeenCalledWith('Всё проверено');

    fireEvent.click(screen.getByRole('button', { name: /Сбросить/i }));
    expect(onResetSteps).toHaveBeenCalledWith('art-1:b-chk');
  });

  it('covers FolderView breadcrumbs/empty state and ArticleView callout, image lightbox, and move modal', () => {
    const onNavigateHome = vi.fn();
    const onNavigateClient = vi.fn();
    const onCreate = vi.fn();
    const onSelectArticle = vi.fn();

    const { rerender, unmount: unmountFolder } = render(
      <FolderView
        clientId="all"
        category="Общее"
        clients={clients}
        articles={[]}
        canEdit={true}
        onSelectArticle={onSelectArticle}
        onNavigateHome={onNavigateHome}
        onNavigateClient={onNavigateClient}
        onCreateArticleInFolder={onCreate}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /base/i }));
    expect(onNavigateHome).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Общий регламент' }));
    expect(onNavigateClient).toHaveBeenCalledWith('all');
    fireEvent.click(screen.getByRole('button', { name: 'Создать статью' }));
    expect(onCreate).toHaveBeenCalledWith('all', 'Общее');

    rerender(
      <FolderView
        clientId="c1"
        category="Табель"
        clients={clients}
        articles={[{ ...sampleArticle, blocksLoaded: false }]}
        canEdit={false}
        onSelectArticle={onSelectArticle}
        onNavigateHome={onNavigateHome}
        onNavigateClient={onNavigateClient}
        onCreateArticleInFolder={onCreate}
      />
    );
    expect(screen.getByText('2 тегов')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Проверка табеля'));
    expect(onSelectArticle).toHaveBeenCalled();
    unmountFolder();

    const richArticle: Article = {
      ...sampleArticle,
      clientId: 'all',
      category: 'Общее',
      blocks: [
        ...sampleArticle.blocks,
        { id: 'b-txt', type: 'text', heading: 'Детали', content: 'Текст блока' },
        { id: 'b-blue', type: 'warning', tone: 'blue', title: '', content: 'Справка' },
        { id: 'b-esc', type: 'callout', kind: 'escalation', title: '', content: 'На L2' },
        { id: 'b-note', type: 'callout', kind: 'note', title: '', content: 'Важная заметка' },
        { id: 'b-img', type: 'image', title: 'Схема', imageUrl: 'https://cdn.test/s.png', caption: 'Рис. 1' },
      ],
    };

    const onArtNavHome = vi.fn();
    const onArtNavClient = vi.fn();
    const onArtNavFolder = vi.fn();
    const onEditArticle = vi.fn();
    const onOpenHistory = vi.fn();

    render(
      <ArticleView
        article={richArticle}
        clients={clients}
        foldersByClient={{ all: ['Общее'], c1: ['Табель', 'Архив'] }}
        canEdit={true}
        checklistProgress={{}}
        onToggleStep={vi.fn()}
        onResetSteps={vi.fn()}
        onNavigateHome={onArtNavHome}
        onNavigateClient={onArtNavClient}
        onNavigateFolder={onArtNavFolder}
        onEditArticle={onEditArticle}
        onOpenHistory={onOpenHistory}
        onMoveArticle={vi.fn()}
      />
    );

    expect(screen.getByText('Правила эскалации')).toBeInTheDocument();
    expect(screen.getByText('Заметка')).toBeInTheDocument();
    expect(screen.getByText('Важно для этого клиента')).toBeInTheDocument();

    // Open image lightbox and close it
    fireEvent.click(screen.getByAltText('Рис. 1').closest('button')!);
    fireEvent.keyDown(window, { key: 'Escape' });

    // Breadcrumbs & action buttons
    fireEvent.click(screen.getByRole('button', { name: 'base' }));
    expect(onArtNavHome).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Общий регламент' }));
    expect(onArtNavClient).toHaveBeenCalledWith('all');
    fireEvent.click(screen.getByRole('button', { name: 'Общее' }));
    expect(onArtNavFolder).toHaveBeenCalledWith({ clientId: 'all', category: 'Общее' });
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать' }));
    expect(onEditArticle).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /История версий/i }));
    expect(onOpenHistory).toHaveBeenCalled();

    // Open move modal and close via backdrop mousedown
    fireEvent.click(screen.getByRole('button', { name: /Перенести/i }));
    const moveDialog = screen.getByRole('dialog', { name: 'Перенести статью' });
    fireEvent.mouseDown(moveDialog);
    expect(screen.queryByRole('dialog', { name: 'Перенести статью' })).toBeNull();
  });
});
