import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArticleEditor } from '../knowledge/ArticleEditor';
import { ArticleView } from '../knowledge/ArticleView';
import { FolderView } from '../knowledge/FolderView';
import { Sidebar } from '../knowledge/Sidebar';
import { Article, CategoryInfo, ClientInfo } from '../../types/knowledge';
import { buildNavigationTree } from '../../utils/knowledgeSearch';

const clients: ClientInfo[] = [
  { id: 'all', name: 'Все общие регламенты', shortDesc: 'Базовые' },
  { id: 'c1', name: 'Клиент Альфа', shortDesc: 'Ритейл' },
];

const nestedCategories: CategoryInfo[] = [
  { id: 'cat-1', clientId: 'all', name: 'Корневая', parentId: null },
  { id: 'cat-2', clientId: 'all', name: 'Подпапка', parentId: 'cat-1' },
  { id: 'cat-3', clientId: 'all', name: 'Глубокая', parentId: 'cat-2' },
];

const nestedArticle: Article = {
  id: 'art-nested',
  title: 'Регламент внутри подпапки',
  clientId: 'all',
  categoryId: 'cat-3',
  category: 'Глубокая',
  summary: 'Описание',
  keywords: ['тег'],
  updatedAt: '15.11.2026',
  blocks: [{ id: 'b1', type: 'text', content: 'Содержимое регламента' }],
};

describe('Nested directories UI across Sidebar, ArticleView, FolderView, and ArticleEditor', () => {
  it('keeps nested folders collapsed by default, creates subfolders via hover +, and auto-expands ancestor chain for active article', () => {
    const tree = buildNavigationTree([nestedArticle], 'all', { all: [] }, nestedCategories);
    const onCreateFolder = vi.fn();

    const { rerender } = render(
      <Sidebar
        tree={tree}
        clients={clients}
        selectedClientId="all"
        selectedClientName="Все общие регламенты"
        canEdit={true}
        activeArticleId={null}
        activeFolder={null}
        isHomeActive={true}
        onSelectClient={vi.fn()}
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

    // Root is visible, nested children & article are hidden by default
    expect(screen.getByText('Корневая')).toBeInTheDocument();
    expect(screen.queryByText('Подпапка')).toBeNull();
    expect(screen.queryByText('Регламент внутри подпапки')).toBeNull();

    // Hover '+' creates child subfolder with parentId = 'cat-1'
    fireEvent.click(screen.getByLabelText('Создать подпапку в Корневая'));
    const subInput = screen.getByLabelText('Название подпапки в Корневая');
    fireEvent.change(subInput, { target: { value: 'Новая подпапка' } });
    fireEvent.submit(subInput.closest('form')!);
    expect(onCreateFolder).toHaveBeenCalledWith('all', 'Новая подпапка', 'cat-1');

    // Opening nested article expands entire ancestor chain
    rerender(
      <Sidebar
        tree={tree}
        clients={clients}
        selectedClientId="all"
        selectedClientName="Все общие регламенты"
        canEdit={true}
        activeArticleId="art-nested"
        activeFolder={null}
        isHomeActive={false}
        onSelectClient={vi.fn()}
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

    expect(screen.getByText('Подпапка')).toBeInTheDocument();
    expect(screen.getByText('Глубокая')).toBeInTheDocument();
    expect(screen.getByText('Регламент внутри подпапки')).toBeInTheDocument();
  });

  it('renders full clickable breadcrumbs in ArticleView and FolderView and selects hierarchical paths in ArticleEditor and Move modal', () => {
    const onNavigateFolder = vi.fn();
    const onMoveArticle = vi.fn();

    const { unmount } = render(
      <ArticleView
        article={nestedArticle}
        clients={clients}
        foldersByClient={{ all: ['Корневая', 'Подпапка', 'Глубокая'] }}
        categories={nestedCategories}
        canEdit={true}
        checklistProgress={{}}
        onToggleStep={vi.fn()}
        onResetSteps={vi.fn()}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onNavigateFolder={onNavigateFolder}
        onEditArticle={vi.fn()}
        onOpenHistory={vi.fn()}
        onMoveArticle={onMoveArticle}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Корневая' }));
    expect(onNavigateFolder).toHaveBeenCalledWith({
      clientId: 'all',
      category: 'Корневая',
      categoryId: 'cat-1',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Подпапка' }));
    expect(onNavigateFolder).toHaveBeenCalledWith({
      clientId: 'all',
      category: 'Подпапка',
      categoryId: 'cat-2',
    });

    // Open Move modal and verify full path options
    fireEvent.click(screen.getByRole('button', { name: /Перенести/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Выбор директории при переносе' }));
    expect(
      screen.getByRole('option', { name: 'Корневая / Подпапка' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'Корневая / Подпапка' }));
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    expect(onMoveArticle).toHaveBeenCalledWith('art-nested', 'all', 'Подпапка', 'cat-2');
    unmount();

    // FolderView shows nested subfolders and full parent breadcrumbs
    const onSelectFolder = vi.fn();
    const { unmount: unmountFolder } = render(
      <FolderView
        clientId="all"
        category="Подпапка"
        categoryId="cat-2"
        categories={nestedCategories}
        clients={clients}
        articles={[nestedArticle]}
        canEdit={true}
        onSelectArticle={vi.fn()}
        onSelectFolder={onSelectFolder}
        onNavigateHome={vi.fn()}
        onNavigateClient={vi.fn()}
        onCreateArticleInFolder={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Корневая' }));
    expect(onSelectFolder).toHaveBeenCalledWith({
      clientId: 'all',
      category: 'Корневая',
      categoryId: 'cat-1',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Глубокая' }));
    expect(onSelectFolder).toHaveBeenCalledWith({
      clientId: 'all',
      category: 'Глубокая',
      categoryId: 'cat-3',
    });
    unmountFolder();

    // ArticleEditor displays full path options and preserves subfolder categoryId on submit
    const onSave = vi.fn();
    render(
      <ArticleEditor
        mode="create"
        initialArticle={null}
        defaultClientId="all"
        defaultCategory="Подпапка"
        defaultCategoryId="cat-2"
        clients={clients}
        foldersByClient={{ all: ['Корневая', 'Подпапка', 'Глубокая'] }}
        categories={nestedCategories}
        authorUsername="@editor"
        onCreateFolder={vi.fn()}
        onSave={onSave}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText('Заголовок статьи'), {
      target: { value: 'Новая статья' },
    });
    fireEvent.change(screen.getByLabelText('Содержимое текстового блока'), {
      target: { value: 'Текст регламента' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Директория статьи' }));
    fireEvent.click(
      screen.getByRole('option', { name: 'Корневая / Подпапка / Глубокая' })
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Сохранить статью' })[0]
    );

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Новая статья',
        clientId: 'all',
        category: 'Глубокая',
        categoryId: 'cat-3',
      }),
      undefined,
      undefined
    );
  });
});
