import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppUser, ClientInfo } from '../../types/knowledge';
import { Course, CourseAssignment } from '../../types/learning';
import { CourseBuilder } from '../learning/CourseBuilder';
import { LearningModule } from '../learning/LearningModule';

const clients: ClientInfo[] = [
  { id: 'all', name: 'Все общие регламенты', shortDesc: '' },
  { id: 'c1', name: 'Очень длинное название корпоративного клиента', shortDesc: '' },
];

const employeeUser: AppUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'emp@corp.ru',
  username: '@emp',
  displayName: 'Сотрудник',
  role: 'reader',
};

const trainerUser: AppUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'trainer@corp.ru',
  username: '@trainer',
  displayName: 'Тренер',
  role: 'editor',
};

const sampleCourses: Course[] = [
  {
    id: 'c-public',
    title: 'Открытый вводный курс',
    description: 'Доступен всем сотрудникам',
    courseType: 'onboarding',
    clientId: 'c1',
    presentationUrl: 'https://cdn.test/public.pdf',
    totalSlides: 3,
    slideNotes: [],
    questions: [],
    passingScore: 80,
    visibility: 'public',
  },
  {
    id: 'c-assigned',
    title: 'Закрытый курс по назначению',
    description: 'Только назначенным',
    courseType: 'mandatory',
    clientId: 'all',
    presentationUrl: 'https://cdn.test/assigned.pdf',
    totalSlides: 2,
    slideNotes: [],
    questions: [],
    passingScore: 80,
    visibility: 'assigned_only',
  },
  {
    id: 'c-draft',
    title: 'Черновик нового регламента',
    description: 'Виден только тренерам',
    courseType: 'optional',
    clientId: 'all',
    presentationUrl: 'https://cdn.test/draft.pdf',
    totalSlides: 4,
    slideNotes: [],
    questions: [],
    passingScore: 80,
    visibility: 'draft',
  },
];

describe('Course visibility in LearningModule and CourseBuilder', () => {
  it('filters courses for employees by visibility and keeps card badges minimal', () => {
    const assignments: CourseAssignment[] = [
      {
        id: 'a-draft',
        courseId: 'c-draft',
        userId: employeeUser.id,
        deadline: null,
        status: 'assigned',
        currentSlide: 1,
        bestScore: null,
        attemptsCount: 0,
        completedAt: null,
      },
    ];

    const { rerender } = render(
      <LearningModule
        currentUser={employeeUser}
        canManage={false}
        clients={clients}
        articles={[]}
        courses={sampleCourses}
        assignments={assignments}
        profiles={[]}
        loading={false}
        onCreateCourse={vi.fn()}
        onUpdateCourse={vi.fn()}
        onDeleteCourse={vi.fn()}
        onAssignCourse={vi.fn()}
        onUpdateProgress={vi.fn()}
        onSubmitQuiz={vi.fn()}
        onResetAssignmentProgress={vi.fn()}
        onDeleteAssignment={vi.fn()}
        onOpenKnowledgeArticle={vi.fn()}
      />
    );

    // Employee sees unassigned public course (without "Общедоступный" badge), does NOT see unassigned assigned_only or draft
    expect(screen.getByText('Открытый вводный курс')).toBeInTheDocument();
    expect(screen.getByText('Очень длинное название корпоративного клиента')).toHaveClass('truncate', 'max-w-[130px]');
    expect(screen.queryByText('Общедоступный')).toBeNull();
    expect(screen.queryByText('Закрытый курс по назначению')).toBeNull();
    expect(screen.queryByText('Черновик нового регламента')).toBeNull();

    // Once assigned_only is assigned to the employee, it becomes visible without trainer-only visibility badge
    rerender(
      <LearningModule
        currentUser={employeeUser}
        canManage={false}
        clients={clients}
        articles={[]}
        courses={sampleCourses}
        assignments={[
          ...assignments,
          {
            id: 'a-assigned',
            courseId: 'c-assigned',
            userId: employeeUser.id,
            deadline: null,
            status: 'assigned',
            currentSlide: 1,
            bestScore: null,
            attemptsCount: 0,
            completedAt: null,
          },
        ]}
        profiles={[]}
        loading={false}
        onCreateCourse={vi.fn()}
        onUpdateCourse={vi.fn()}
        onDeleteCourse={vi.fn()}
        onAssignCourse={vi.fn()}
        onUpdateProgress={vi.fn()}
        onSubmitQuiz={vi.fn()}
        onResetAssignmentProgress={vi.fn()}
        onDeleteAssignment={vi.fn()}
        onOpenKnowledgeArticle={vi.fn()}
      />
    );

    expect(screen.getByText('Закрытый курс по назначению')).toBeInTheDocument();
    expect(screen.queryByText('По назначению')).toBeNull();
    expect(screen.queryByText('Общедоступный')).toBeNull();

    // Trainer sees all three courses and only non-public visibility badges ("По назначению", "Черновик")
    rerender(
      <LearningModule
        currentUser={trainerUser}
        canManage={true}
        clients={clients}
        articles={[]}
        courses={sampleCourses}
        assignments={[]}
        profiles={[employeeUser]}
        loading={false}
        onCreateCourse={vi.fn()}
        onUpdateCourse={vi.fn()}
        onDeleteCourse={vi.fn()}
        onAssignCourse={vi.fn()}
        onUpdateProgress={vi.fn()}
        onSubmitQuiz={vi.fn()}
        onResetAssignmentProgress={vi.fn()}
        onDeleteAssignment={vi.fn()}
        onOpenKnowledgeArticle={vi.fn()}
      />
    );

    expect(screen.getByText('Открытый вводный курс')).toBeInTheDocument();
    expect(screen.getByText('Закрытый курс по назначению')).toBeInTheDocument();
    expect(screen.getByText('Черновик нового регламента')).toBeInTheDocument();
    expect(screen.queryByText('Общедоступный')).toBeNull();
    expect(screen.getByText('По назначению')).toBeInTheDocument();
    expect(screen.getByText('Черновик')).toBeInTheDocument();
  });

  it('allows selecting visibility mode in CourseBuilder and submits it', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <CourseBuilder
        mode="create"
        initialCourse={null}
        clients={clients}
        articles={[]}
        onSave={onSave}
        onCancel={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Название курса/i), {
      target: { value: 'Новый курс с видимостью' },
    });
    fireEvent.change(screen.getByLabelText(/URL презентации/i), {
      target: { value: 'https://cdn.test/slides.pdf' },
    });
    fireEvent.click(screen.getByLabelText(/Только по назначению/i));
    fireEvent.submit(screen.getByRole('button', { name: /Сохранить курс/i }).closest('form')!);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Новый курс с видимостью',
          presentationUrl: 'https://cdn.test/slides.pdf',
          visibility: 'assigned_only',
        }),
        undefined
      );
    });
  });
});
