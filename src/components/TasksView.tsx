import React, { useState } from 'react';
import {
  Plus,
  Check,
  Trash2,
  Pencil,
  Target,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const TasksView: React.FC = () => {
  const {
    tasks,
    activeTaskId,
    setActiveTaskId,
    addTask,
    editTask,
    deleteTask,
    toggleTaskComplete,
    setActiveTab,
  } = useApp();

  const [newTitle, setNewTitle] = useState('');
  const [newEst, setNewEst] = useState(1);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const activeTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addTask(newTitle, newEst);
    setNewTitle('');
    setNewEst(1);
  };

  const startEdit = (id: string, currentTitle: string) => {
    setEditingId(id);
    setEditingText(currentTitle);
  };

  const saveEdit = (id: string) => {
    if (editingText.trim()) {
      editTask(id, editingText);
    }
    setEditingId(null);
    setEditingText('');
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Task Manager</h1>
          <p className="page-subtitle">
            Select an active task to anchor your Pomodoro session. Completed tasks auto-clean after
            24 hours or at midnight.
          </p>
        </div>
      </div>

      {/* Add Task Form */}
      <form className="glass-card add-task-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="styled-input flex-1"
          placeholder="Add a focused task..."
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
        />
        <div className="est-input-wrap" title="Estimated Pomodoros">
          <span className="muted-xs">Est.</span>
          <input
            type="number"
            min={1}
            max={12}
            value={newEst}
            onChange={(e) => setNewEst(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
            className="est-number-input"
          />
        </div>
        <button type="submit" className="btn-primary">
          <Plus size={16} /> Add Task
        </button>
      </form>

      {/* Active Tasks List */}
      <section className="section-block">
        <h2 className="section-title">Active Tasks ({activeTasks.length})</h2>
        {activeTasks.length === 0 ? (
          <div className="glass-card empty-state">
            <Sparkles size={24} className="accent-icon" />
            <p>Your task list is clear. Add a task above to guide your next focus session.</p>
          </div>
        ) : (
          <div className="task-list">
            {activeTasks.map((task) => {
              const isSelected = activeTaskId === task.id;
              return (
                <div
                  key={task.id}
                  className={`glass-card task-row ${isSelected ? 'active-task' : ''}`}
                >
                  <button
                    className="task-check-btn"
                    onClick={() => toggleTaskComplete(task.id)}
                    title="Mark complete"
                  >
                    <span className="check-circle" />
                  </button>

                  {editingId === task.id ? (
                    <div className="task-edit-wrap">
                      <input
                        type="text"
                        className="styled-input flex-1"
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveEdit(task.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                      />
                      <button className="btn-primary btn-sm" onClick={() => saveEdit(task.id)}>
                        Save
                      </button>
                      <button className="btn-icon-sm" onClick={() => setEditingId(null)}>
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div
                        className="task-content"
                        onClick={() => setActiveTaskId(isSelected ? null : task.id)}
                      >
                        <div className="task-title">{task.title}</div>
                        <div className="task-meta">
                          {task.completedPomodoros || 0} / {task.estimatedPomodoros || 1} sessions
                          {isSelected && <span className="active-pill">Active Focus</span>}
                        </div>
                      </div>

                      <div className="task-actions">
                        <button
                          className={`btn-icon-sm ${isSelected ? 'accent-btn' : ''}`}
                          onClick={() => {
                            setActiveTaskId(task.id);
                            setActiveTab('timer');
                          }}
                          title="Focus on this task"
                        >
                          <Target size={15} />
                        </button>
                        <button
                          className="btn-icon-sm"
                          onClick={() => startEdit(task.id, task.title)}
                          title="Edit task"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="btn-icon-sm danger-hover"
                          onClick={() => deleteTask(task.id)}
                          title="Delete task"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Today */}
      {completedTasks.length > 0 && (
        <section className="section-block">
          <h2 className="section-title">Completed Today ({completedTasks.length})</h2>
          <div className="task-list">
            {completedTasks.map((task) => (
              <div key={task.id} className="glass-card task-row completed">
                <button
                  className="task-check-btn checked"
                  onClick={() => toggleTaskComplete(task.id)}
                  title="Mark incomplete"
                >
                  <Check size={14} />
                </button>
                <div className="task-content">
                  <div className="task-title strikethrough">{task.title}</div>
                  {task.completedAt && (
                    <div className="task-meta">
                      Completed at{' '}
                      {new Date(task.completedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  )}
                </div>
                <button
                  className="btn-icon-sm danger-hover"
                  onClick={() => deleteTask(task.id)}
                  title="Delete task"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
