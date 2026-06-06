/* ============================================
   TASKFLOW — Application Logic
   ============================================ */

(function () {
  'use strict';

  // ===========================================
  // DATA LAYER
  // ===========================================

  const STORAGE_KEY = 'taskflow_tasks';

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
  }

  function loadTasks() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  function saveTasks(tasks) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }

  // ===========================================
  // STATE
  // ===========================================

  let tasks = loadTasks();
  let currentFilter = 'all';
  let currentSort = 'newest';
  let searchQuery = '';
  let editingTaskId = null;
  let deletingTaskId = null;

  // ===========================================
  // DOM REFERENCES
  // ===========================================

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const dom = {
    sidebar: $('#sidebar'),
    menuToggle: $('#menu-toggle'),
    searchInput: $('#search-input'),
    btnSort: $('#btn-sort'),
    sortDropdown: $('#sort-dropdown'),
    btnAddTask: $('#btn-add-task'),
    taskList: $('#task-list'),
    emptyState: $('#empty-state'),
    emptyTitle: $('#empty-title'),
    contentTitle: $('#content-title'),
    contentSubtitle: $('#content-subtitle'),
    modalOverlay: $('#modal-overlay'),
    taskModal: $('#task-modal'),
    modalTitle: $('#modal-title'),
    taskForm: $('#task-form'),
    titleInput: $('#task-title-input'),
    descInput: $('#task-description-input'),
    categoryInput: $('#task-category-input'),
    priorityInput: $('#task-priority-input'),
    dueInput: $('#task-due-input'),
    btnCancel: $('#btn-cancel'),
    btnSave: $('#btn-save'),
    modalClose: $('#modal-close'),
    deleteOverlay: $('#delete-overlay'),
    btnDeleteCancel: $('#btn-delete-cancel'),
    btnDeleteConfirm: $('#btn-delete-confirm'),
    toastContainer: $('#toast-container'),
    progressValue: $('#progress-value'),
    progressFill: $('#progress-fill'),
    progressDetail: $('#progress-detail'),
  };

  // ===========================================
  // HELPERS
  // ===========================================

  function isToday(dateStr) {
    if (!dateStr) return false;
    const today = new Date();
    const d = new Date(dateStr + 'T00:00:00');
    return d.getFullYear() === today.getFullYear() &&
           d.getMonth() === today.getMonth() &&
           d.getDate() === today.getDate();
  }

  function isUpcoming(dateStr) {
    if (!dateStr) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(dateStr + 'T00:00:00');
    return d >= today;
  }

  function isOverdue(dateStr) {
    if (!dateStr) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(dateStr + 'T00:00:00');
    return d < today;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    const options = { month: 'short', day: 'numeric' };
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    if (isToday(dateStr)) return 'Today';
    if (d.getFullYear() === tomorrow.getFullYear() &&
        d.getMonth() === tomorrow.getMonth() &&
        d.getDate() === tomorrow.getDate()) return 'Tomorrow';

    if (d.getFullYear() !== today.getFullYear()) {
      options.year = 'numeric';
    }
    return d.toLocaleDateString('en-US', options);
  }

  const priorityWeight = { urgent: 0, high: 1, medium: 2, low: 3 };

  // ===========================================
  // FILTERING & SORTING
  // ===========================================

  function getFilteredTasks() {
    let filtered = [...tasks];

    // Apply search
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(t =>
        t.title.toLowerCase().includes(q) ||
        (t.description && t.description.toLowerCase().includes(q))
      );
    }

    // Apply filter
    switch (currentFilter) {
      case 'today':
        filtered = filtered.filter(t => isToday(t.dueDate) && !t.completed);
        break;
      case 'upcoming':
        filtered = filtered.filter(t => isUpcoming(t.dueDate) && !t.completed);
        break;
      case 'completed':
        filtered = filtered.filter(t => t.completed);
        break;
      case 'category-personal':
        filtered = filtered.filter(t => t.category === 'personal');
        break;
      case 'category-work':
        filtered = filtered.filter(t => t.category === 'work');
        break;
      case 'category-health':
        filtered = filtered.filter(t => t.category === 'health');
        break;
      case 'category-learning':
        filtered = filtered.filter(t => t.category === 'learning');
        break;
      // 'all' — no extra filter
    }

    // Apply sort
    switch (currentSort) {
      case 'newest':
        filtered.sort((a, b) => b.createdAt - a.createdAt);
        break;
      case 'oldest':
        filtered.sort((a, b) => a.createdAt - b.createdAt);
        break;
      case 'priority':
        filtered.sort((a, b) => (priorityWeight[a.priority] ?? 2) - (priorityWeight[b.priority] ?? 2));
        break;
      case 'due-date':
        filtered.sort((a, b) => {
          if (!a.dueDate && !b.dueDate) return 0;
          if (!a.dueDate) return 1;
          if (!b.dueDate) return -1;
          return new Date(a.dueDate) - new Date(b.dueDate);
        });
        break;
      case 'alphabetical':
        filtered.sort((a, b) => a.title.localeCompare(b.title));
        break;
    }

    return filtered;
  }

  // ===========================================
  // RENDERING
  // ===========================================

  function renderTasks() {
    const filtered = getFilteredTasks();

    if (filtered.length === 0) {
      dom.taskList.innerHTML = '';
      dom.emptyState.style.display = '';
      dom.emptyTitle.textContent = searchQuery
        ? 'No tasks match your search'
        : currentFilter === 'completed'
          ? 'No completed tasks yet'
          : currentFilter === 'today'
            ? 'No tasks due today'
            : 'No tasks yet';
    } else {
      dom.emptyState.style.display = 'none';
      dom.taskList.innerHTML = filtered.map((task, i) => buildTaskCard(task, i)).join('');
    }

    updateBadges();
    updateProgress();
  }

  function buildTaskCard(task, index) {
    const overdue = !task.completed && isOverdue(task.dueDate);
    return `
      <div class="task-card ${task.completed ? 'completed' : ''}"
           data-id="${task.id}"
           data-priority="${task.priority}"
           style="animation-delay: ${index * 40}ms">
        <div class="task-checkbox ${task.completed ? 'checked' : ''}" data-action="toggle" data-id="${task.id}">
          <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M2.5 6l2.5 2.5 4.5-5"/>
          </svg>
        </div>
        <div class="task-body">
          <div class="task-title">${escapeHtml(task.title)}</div>
          ${task.description ? `<div class="task-description">${escapeHtml(task.description)}</div>` : ''}
          <div class="task-meta">
            <span class="task-tag category" data-category="${task.category}">${task.category}</span>
            <span class="task-tag priority" data-priority="${task.priority}">${task.priority}</span>
            ${task.dueDate ? `
              <span class="task-tag due-date ${overdue ? 'overdue' : ''}">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5 1.5v3M11 1.5v3"/></svg>
                ${formatDate(task.dueDate)}
              </span>` : ''}
          </div>
        </div>
        <div class="task-actions">
          <button class="task-action-btn" data-action="edit" data-id="${task.id}" aria-label="Edit task" title="Edit">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11.5 2.5l2 2-8 8H3.5v-2l8-8z"/></svg>
          </button>
          <button class="task-action-btn delete" data-action="delete" data-id="${task.id}" aria-label="Delete task" title="Delete">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13 4l-.7 9.14a1 1 0 01-1 .86H4.7a1 1 0 01-1-.86L3 4m3 3v4m4-4v4M1 4h14M6 4V2.5a.5.5 0 01.5-.5h3a.5.5 0 01.5.5V4"/></svg>
          </button>
        </div>
      </div>`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ===========================================
  // BADGES & PROGRESS
  // ===========================================

  function updateBadges() {
    const active = tasks.filter(t => !t.completed);
    const completed = tasks.filter(t => t.completed);

    setBadge('badge-all', tasks.length);
    setBadge('badge-today', active.filter(t => isToday(t.dueDate)).length);
    setBadge('badge-upcoming', active.filter(t => isUpcoming(t.dueDate)).length);
    setBadge('badge-completed', completed.length);
    setBadge('badge-personal', tasks.filter(t => t.category === 'personal').length);
    setBadge('badge-work', tasks.filter(t => t.category === 'work').length);
    setBadge('badge-health', tasks.filter(t => t.category === 'health').length);
    setBadge('badge-learning', tasks.filter(t => t.category === 'learning').length);
  }

  function setBadge(id, count) {
    const el = document.getElementById(id);
    if (el) el.textContent = count;
  }

  function updateProgress() {
    const todayTasks = tasks.filter(t => isToday(t.dueDate));
    const todayDone = todayTasks.filter(t => t.completed).length;
    const total = todayTasks.length;
    const pct = total === 0 ? 0 : Math.round((todayDone / total) * 100);

    dom.progressValue.textContent = pct + '%';
    dom.progressFill.style.width = pct + '%';
    dom.progressDetail.textContent = `${todayDone} of ${total} tasks done`;
  }

  // ===========================================
  // TASK CRUD
  // ===========================================

  function addTask(data) {
    const task = {
      id: generateId(),
      title: data.title.trim(),
      description: data.description.trim(),
      category: data.category,
      priority: data.priority,
      dueDate: data.dueDate || null,
      completed: false,
      createdAt: Date.now(),
    };
    tasks.unshift(task);
    saveTasks(tasks);
    renderTasks();
    showToast('Task created!', 'success');
  }

  function updateTask(id, data) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    task.title = data.title.trim();
    task.description = data.description.trim();
    task.category = data.category;
    task.priority = data.priority;
    task.dueDate = data.dueDate || null;
    saveTasks(tasks);
    renderTasks();
    showToast('Task updated!', 'info');
  }

  function toggleTask(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    task.completed = !task.completed;
    saveTasks(tasks);
    renderTasks();
    if (task.completed) {
      showToast('Task completed! 🎉', 'success');
    }
  }

  function deleteTask(id) {
    const card = dom.taskList.querySelector(`[data-id="${id}"]`);
    if (card) {
      card.classList.add('removing');
      setTimeout(() => {
        tasks = tasks.filter(t => t.id !== id);
        saveTasks(tasks);
        renderTasks();
        showToast('Task deleted', 'error');
      }, 300);
    } else {
      tasks = tasks.filter(t => t.id !== id);
      saveTasks(tasks);
      renderTasks();
    }
  }

  // ===========================================
  // MODAL
  // ===========================================

  function openModal(taskId) {
    editingTaskId = taskId || null;

    if (editingTaskId) {
      const task = tasks.find(t => t.id === editingTaskId);
      if (!task) return;
      dom.modalTitle.textContent = 'Edit Task';
      dom.btnSave.innerHTML = `
        <svg viewBox="0 0 20 20" fill="currentColor"><path d="M6 10l3 3 5-6" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>
        Save Changes`;
      dom.titleInput.value = task.title;
      dom.descInput.value = task.description || '';
      dom.categoryInput.value = task.category;
      dom.priorityInput.value = task.priority;
      dom.dueInput.value = task.dueDate || '';
    } else {
      dom.modalTitle.textContent = 'New Task';
      dom.btnSave.innerHTML = `
        <svg viewBox="0 0 20 20" fill="currentColor"><path d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"/></svg>
        Create Task`;
      dom.taskForm.reset();
      dom.priorityInput.value = 'medium';
    }

    dom.modalOverlay.classList.add('open');
    setTimeout(() => dom.titleInput.focus(), 200);
  }

  function closeModal() {
    dom.modalOverlay.classList.remove('open');
    editingTaskId = null;
  }

  function openDeleteModal(id) {
    deletingTaskId = id;
    dom.deleteOverlay.classList.add('open');
  }

  function closeDeleteModal() {
    dom.deleteOverlay.classList.remove('open');
    deletingTaskId = null;
  }

  // ===========================================
  // TOAST NOTIFICATIONS
  // ===========================================

  function showToast(message, type = 'info') {
    const iconMap = {
      success: `<svg class="toast-icon" viewBox="0 0 20 20" fill="none" stroke="#34d399" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M7 10l2 2 4-4"/></svg>`,
      error: `<svg class="toast-icon" viewBox="0 0 20 20" fill="none" stroke="#ef4444" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M7.5 7.5l5 5M12.5 7.5l-5 5"/></svg>`,
      info: `<svg class="toast-icon" viewBox="0 0 20 20" fill="none" stroke="#8b5cf6" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="M10 9v4M10 7h.01"/></svg>`,
    };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `${iconMap[type] || iconMap.info}<span>${message}</span>`;
    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 300);
    }, 2800);
  }

  // ===========================================
  // NAV FILTER TITLES
  // ===========================================

  const filterTitles = {
    all: ['All Tasks', 'Manage and organize everything in one place'],
    today: ['Today', "Tasks that are due today"],
    upcoming: ['Upcoming', 'Tasks with future due dates'],
    completed: ['Completed', 'Tasks you\'ve already finished'],
    'category-personal': ['Personal', 'Your personal tasks and errands'],
    'category-work': ['Work', 'Professional and work-related tasks'],
    'category-health': ['Health', 'Health and fitness goals'],
    'category-learning': ['Learning', 'Educational goals and study tasks'],
  };

  function setFilter(filter) {
    currentFilter = filter;
    $$('.nav-item').forEach(btn => btn.classList.remove('active'));
    const activeBtn = $(`.nav-item[data-filter="${filter}"]`);
    if (activeBtn) activeBtn.classList.add('active');

    const [title, subtitle] = filterTitles[filter] || ['Tasks', ''];
    dom.contentTitle.textContent = title;
    dom.contentSubtitle.textContent = subtitle;

    renderTasks();

    // Close sidebar on mobile
    if (window.innerWidth <= 768) {
      dom.sidebar.classList.remove('open');
    }
  }

  // ===========================================
  // EVENT LISTENERS
  // ===========================================

  // Sidebar navigation
  $$('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter;
      if (filter) setFilter(filter);
    });
  });

  // Mobile menu toggle
  dom.menuToggle.addEventListener('click', () => {
    dom.sidebar.classList.toggle('open');
  });

  // Close sidebar on outside click (mobile)
  document.addEventListener('click', (e) => {
    if (window.innerWidth <= 768 &&
        dom.sidebar.classList.contains('open') &&
        !dom.sidebar.contains(e.target) &&
        !dom.menuToggle.contains(e.target)) {
      dom.sidebar.classList.remove('open');
    }
  });

  // Search
  dom.searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderTasks();
  });

  // Sort toggle
  dom.btnSort.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.sortDropdown.classList.toggle('open');
  });

  // Sort options
  $$('.sort-option').forEach(btn => {
    btn.addEventListener('click', () => {
      currentSort = btn.dataset.sort;
      $$('.sort-option').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      dom.sortDropdown.classList.remove('open');
      renderTasks();
    });
  });

  // Close sort dropdown on outside click
  document.addEventListener('click', (e) => {
    if (!dom.sortDropdown.contains(e.target) && !dom.btnSort.contains(e.target)) {
      dom.sortDropdown.classList.remove('open');
    }
  });

  // Add task button
  dom.btnAddTask.addEventListener('click', () => openModal());

  // Task list delegated events
  dom.taskList.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;

    const action = target.dataset.action;
    const id = target.dataset.id;

    switch (action) {
      case 'toggle':
        toggleTask(id);
        break;
      case 'edit':
        openModal(id);
        break;
      case 'delete':
        openDeleteModal(id);
        break;
    }
  });

  // Modal form submit
  dom.taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      title: dom.titleInput.value,
      description: dom.descInput.value,
      category: dom.categoryInput.value,
      priority: dom.priorityInput.value,
      dueDate: dom.dueInput.value,
    };

    if (!data.title.trim()) {
      dom.titleInput.focus();
      return;
    }

    if (editingTaskId) {
      updateTask(editingTaskId, data);
    } else {
      addTask(data);
    }

    closeModal();
  });

  // Modal close
  dom.modalClose.addEventListener('click', closeModal);
  dom.btnCancel.addEventListener('click', closeModal);
  dom.modalOverlay.addEventListener('click', (e) => {
    if (e.target === dom.modalOverlay) closeModal();
  });

  // Delete modal
  dom.btnDeleteCancel.addEventListener('click', closeDeleteModal);
  dom.btnDeleteConfirm.addEventListener('click', () => {
    if (deletingTaskId) {
      deleteTask(deletingTaskId);
      closeDeleteModal();
    }
  });
  dom.deleteOverlay.addEventListener('click', (e) => {
    if (e.target === dom.deleteOverlay) closeDeleteModal();
  });

  // Keyboard: Escape to close modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (dom.deleteOverlay.classList.contains('open')) {
        closeDeleteModal();
      } else if (dom.modalOverlay.classList.contains('open')) {
        closeModal();
      }
    }
  });

  // ===========================================
  // INITIALIZATION
  // ===========================================

  // Seed with demo tasks if empty
  if (tasks.length === 0) {
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().slice(0, 10);
    const nextWeek = new Date(today);
    nextWeek.setDate(today.getDate() + 5);
    const nextWeekStr = nextWeek.toISOString().slice(0, 10);

    const demoTasks = [
      {
        id: generateId(),
        title: 'Design the new landing page',
        description: 'Create wireframes and mockups for the upcoming product launch page. Focus on conversion optimization.',
        category: 'work',
        priority: 'high',
        dueDate: todayStr,
        completed: false,
        createdAt: Date.now() - 1000,
      },
      {
        id: generateId(),
        title: 'Morning workout routine',
        description: '30 min cardio + 20 min strength training. Don\'t skip leg day!',
        category: 'health',
        priority: 'medium',
        dueDate: todayStr,
        completed: true,
        createdAt: Date.now() - 2000,
      },
      {
        id: generateId(),
        title: 'Read "Atomic Habits" — Chapter 5',
        description: 'Take notes on identity-based habits and how to build systems over goals.',
        category: 'learning',
        priority: 'low',
        dueDate: tomorrowStr,
        completed: false,
        createdAt: Date.now() - 3000,
      },
      {
        id: generateId(),
        title: 'Prepare quarterly report',
        description: 'Compile Q2 metrics, create charts, and write executive summary for the board meeting.',
        category: 'work',
        priority: 'urgent',
        dueDate: todayStr,
        completed: false,
        createdAt: Date.now() - 4000,
      },
      {
        id: generateId(),
        title: 'Grocery shopping',
        description: 'Fruits, vegetables, chicken, rice, and olive oil. Check pantry before leaving.',
        category: 'personal',
        priority: 'medium',
        dueDate: tomorrowStr,
        completed: false,
        createdAt: Date.now() - 5000,
      },
      {
        id: generateId(),
        title: 'Complete JavaScript course module 12',
        description: 'Async/Await patterns and error handling in modern JavaScript.',
        category: 'learning',
        priority: 'medium',
        dueDate: nextWeekStr,
        completed: false,
        createdAt: Date.now() - 6000,
      },
    ];

    tasks = demoTasks;
    saveTasks(tasks);
  }

  renderTasks();
})();
