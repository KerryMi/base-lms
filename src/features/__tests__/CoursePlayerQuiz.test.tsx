import { useEffect, type ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Course } from '../../types/learning';

vi.mock('../learning/PdfSlideCanvas', () => ({
  PdfSlideCanvas: ({
    pageNumber,
    onDocumentLoaded,
    renderOverlay,
  }: {
    pageNumber: number;
    onDocumentLoaded?: (n: number) => void;
    renderOverlay?: () => ReactNode;
  }) => {
    useEffect(() => {
      onDocumentLoaded?.(2);
    }, [onDocumentLoaded]);
    return (
      <div data-testid="mock-pdf-stage">
        <span>Слайд #{pageNumber}</span>
        {renderOverlay?.()}
      </div>
    );
  },
}));

import { CoursePlayer } from '../learning/CoursePlayer';

const testCourse: Course = {
  id: 'course-100',
  title: 'Регламент безопасности',
  description: 'Изучите правила и пройдите тест.',
  courseType: 'mandatory',
  clientId: 'all',
  presentationUrl: 'https://cdn.test/course.pdf',
  totalSlides: 2,
  passingScore: 50,
  visibility: 'public',
  slideNotes: [
    {
      slideNumber: 1,
      note: 'Обязательно нажмите на точку на схеме.',
      hotspots: [
        {
          id: 'hs-1',
          x: 40,
          y: 50,
          title: 'Кнопка подтверждения',
          description: 'Проверьте статус заявки',
          required: true,
        },
      ],
    },
  ],
  questions: [
    {
      id: 'q1',
      text: 'Какой минимальный SLA ответа?',
      type: 'single',
      options: [
        { id: 'opt-15', text: '15 минут' },
        { id: 'opt-60', text: '60 минут' },
      ],
      correctOptionIds: ['opt-15'],
      explanation: 'Стандартный SLA — 15 минут.',
    },
    {
      id: 'q2',
      text: 'Что проверить перед эскалацией?',
      type: 'multiple',
      options: [
        { id: 'm-logs', text: 'Логи терминала' },
        { id: 'm-id', text: 'ID сотрудника' },
      ],
      correctOptionIds: ['m-logs', 'm-id'],
    },
  ],
};

describe('CoursePlayer interactive flow and quiz grading', () => {
  it('unlocks slide via required hotspot, completes quiz, and submits calculated score', async () => {
    const onProgressChange = vi.fn();
    const onSubmitQuiz = vi.fn().mockResolvedValue(undefined);

    render(
      <CoursePlayer
        course={testCourse}
        assignment={null}
        articles={[]}
        canManage={false}
        onBack={vi.fn()}
        onProgressChange={onProgressChange}
        onCompleteWithoutQuiz={vi.fn()}
        onSubmitQuiz={onSubmitQuiz}
        onOpenKnowledgeArticle={vi.fn()}
      />
    );

    const nextSlideBtn = screen.getByRole('button', { name: 'Следующий слайд' });
    expect(nextSlideBtn).toBeDisabled();

    // Visit required hotspot on slide 1
    fireEvent.click(screen.getByRole('button', { name: /Кнопка подтверждения/i }));
    expect(screen.getByText('Проверьте статус заявки')).toBeInTheDocument();

    expect(nextSlideBtn).not.toBeDisabled();
    fireEvent.click(nextSlideBtn);
    expect(onProgressChange).toHaveBeenCalledWith(2);

    // Go to final quiz
    fireEvent.click(screen.getByRole('button', { name: /Перейти к итоговому тесту/i }));
    expect(screen.getByText('Итоговый тест по курсу')).toBeInTheDocument();

    const finishBtn = screen.getByRole('button', { name: 'Завершить тест' });
    expect(finishBtn).toBeDisabled();

    fireEvent.click(screen.getByLabelText('15 минут'));
    fireEvent.click(screen.getByLabelText('Логи терминала'));
    fireEvent.click(screen.getByLabelText('ID сотрудника'));

    expect(finishBtn).not.toBeDisabled();
    fireEvent.click(finishBtn);

    await waitFor(() => {
      expect(onSubmitQuiz).toHaveBeenCalledWith({
        scorePercent: 100,
        passed: true,
        totalSlides: 2,
      });
    });

    expect(await screen.findByText('Тест успешно пройден!')).toBeInTheDocument();
    expect(screen.getByText(/100%/)).toBeInTheDocument();
    expect(screen.getByText('Стандартный SLA — 15 минут.')).toBeInTheDocument();
  });

  it('allows retaking quiz when failing score is submitted', async () => {
    const onSubmitQuiz = vi.fn().mockResolvedValue(undefined);

    render(
      <CoursePlayer
        course={{
          ...testCourse,
          slideNotes: [],
          passingScore: 100,
        }}
        assignment={{
          id: 'asg-1',
          courseId: 'course-100',
          userId: 'u-1',
          deadline: null,
          status: 'in_progress',
          currentSlide: 2,
          bestScore: null,
          attemptsCount: 0,
          completedAt: null,
        }}
        articles={[]}
        canManage={false}
        onBack={vi.fn()}
        onProgressChange={vi.fn()}
        onCompleteWithoutQuiz={vi.fn()}
        onSubmitQuiz={onSubmitQuiz}
        onOpenKnowledgeArticle={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Перейти к итоговому тесту/i }));
    fireEvent.click(screen.getByLabelText('60 минут'));
    fireEvent.click(screen.getByLabelText('Логи терминала'));
    fireEvent.click(screen.getByRole('button', { name: 'Завершить тест' }));

    await waitFor(() => {
      expect(onSubmitQuiz).toHaveBeenCalledWith({
        scorePercent: 0,
        passed: false,
        totalSlides: 2,
      });
    });

    expect(await screen.findByText('Проходной балл не набран')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Пересдать тест' }));
    expect(screen.getByRole('button', { name: 'Завершить тест' })).toBeDisabled();
  });

  it('supports zoom dialog, keyboard navigation, linked KB article, and quiz-free completion', async () => {
    const onProgressChange = vi.fn();
    const onCompleteWithoutQuiz = vi.fn().mockResolvedValue(undefined);
    const onOpenKnowledgeArticle = vi.fn();

    render(
      <CoursePlayer
        course={{
          ...testCourse,
          totalSlides: 1,
          slideNotes: [
            {
              slideNumber: 1,
              note: 'Заметка к слайду',
              articleId: 'kb-art-1',
              articleTitle: 'Инструкция',
              hotspots: [],
            },
          ],
          questions: [],
        }}
        assignment={null}
        articles={[]}
        canManage={true}
        onBack={vi.fn()}
        onProgressChange={onProgressChange}
        onCompleteWithoutQuiz={onCompleteWithoutQuiz}
        onSubmitQuiz={vi.fn()}
        onOpenKnowledgeArticle={onOpenKnowledgeArticle}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Открыть регламент в базе знаний/i }));
    expect(onOpenKnowledgeArticle).toHaveBeenCalledWith('kb-art-1');

    fireEvent.click(screen.getByRole('button', { name: /Увеличить слайд/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onProgressChange).toHaveBeenCalledWith(2);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(onProgressChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: /Завершить курс/i }));
    await waitFor(() => {
      expect(onCompleteWithoutQuiz).toHaveBeenCalledWith(2);
    });
    expect(await screen.findByText(/Курс успешно завершён/i)).toBeInTheDocument();
  });
});
