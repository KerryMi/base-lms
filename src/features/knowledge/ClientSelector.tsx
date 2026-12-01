import { useEffect, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Globe, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ClientId, ClientInfo } from '../../types/knowledge';

interface ClientSelectorProps {
  clients: ClientInfo[];
  selectedClientId: ClientId;
  canEdit: boolean;
  onSelectClient: (clientId: ClientId) => void;
  onAddClient: () => void;
  onEditClient: (client: ClientInfo) => void;
  onDeleteClient: (client: ClientInfo) => void;
}

export function ClientSelector({
  clients,
  selectedClientId,
  canEdit,
  onSelectClient,
  onAddClient,
  onEditClient,
  onDeleteClient,
}: ClientSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? clients[0];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFilterQuery('');
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const filteredClients = clients.filter((client) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      client.name.toLowerCase().includes(q) ||
      client.shortDesc.toLowerCase().includes(q)
    );
  });

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Выбрать клиента: ${selectedClient.name}`}
        title={selectedClient.name}
        className="flex h-9 w-full min-w-0 items-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
      >
        {selectedClient.id === 'all' ? (
          <Globe className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        ) : (
          <Building2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
        )}
        <span className="text-slate-500 dark:text-slate-400 shrink-0">Клиент:</span>
        <span className="min-w-0 flex-1 truncate text-left">{selectedClient.name}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 shrink-0 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Список клиентов"
          className="absolute left-0 right-0 top-full mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl ring-1 ring-slate-950/5 z-50 dark:border-slate-800 dark:bg-slate-900 dark:ring-white/5"
        >
          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Найти клиента..."
              aria-label="Поиск клиента в списке"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-blue-500 dark:focus:bg-slate-800"
            />
          </div>

          <div className="max-h-64 overflow-y-auto space-y-0.5">
            {filteredClients.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Клиент не найден
              </div>
            ) : (
              filteredClients.map((client) => {
                const isSelected = client.id === selectedClientId;
                const isEditable = client.id !== 'all';

                return (
                  <div
                    key={client.id}
                    className={`group flex items-center justify-between gap-1 rounded-lg pr-1 transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelectClient(client.id);
                        setIsOpen(false);
                      }}
                      className="flex flex-1 min-w-0 items-start justify-between gap-2 px-2.5 py-2 text-left"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{client.name}</div>
                        {client.shortDesc && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {client.shortDesc}
                          </div>
                        )}
                      </div>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {canEdit && isEditable && (
                      <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsOpen(false);
                            onEditClient(client);
                          }}
                          aria-label={`Редактировать клиента ${client.name}`}
                          title="Редактировать"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsOpen(false);
                            onDeleteClient(client);
                          }}
                          aria-label={`Удалить клиента ${client.name}`}
                          title="Удалить"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-slate-700 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {canEdit && (
            <div className="mt-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onAddClient();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/50"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Добавить клиента</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
