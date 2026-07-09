export enum TaskStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  PAUSED = 'PAUSED',
  CANCELLED = 'CANCELLED'
}

export interface PublishTask {
  id: string;
  articleId: string;
  accountId: string;
  status: TaskStatus;
  priority: number;        // Higher value = higher priority
  scheduledAt: Date;       // Execution time (immediate if <= now)
  retryCount: number;
  maxRetries: number;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
  /** 跳过 AI 润色和 SEO 优化，直接从文章库发布 */
  skipAI?: boolean;
}

export interface Scheduler {
  /**
   * Schedules a task for publishing.
   */
  schedule(articleId: string, accountId: string, options?: { scheduledAt?: Date; priority?: number; maxRetries?: number }): Promise<PublishTask>;

  /**
   * Pauses a pending or running task.
   */
  pauseTask(taskId: string): Promise<void>;

  /**
   * Resumes a paused task.
   */
  resumeTask(taskId: string): Promise<void>;

  /**
   * Cancels a task, preventing it from running or retrying.
   */
  cancelTask(taskId: string): Promise<void>;

  /**
   * Pauses all tasks in the queue.
   */
  pauseAll(): Promise<void>;

  /**
   * Resumes all paused tasks.
   */
  resumeAll(): Promise<void>;

  /**
   * Sets the concurrency limit for executing tasks.
   */
  setConcurrencyLimit(limit: number): void;
}

export interface TaskQueue {
  enqueue(task: PublishTask): Promise<void>;
  dequeue(): Promise<PublishTask | null>;
  peekNext(): Promise<PublishTask | null>;
  updateStatus(taskId: string, status: TaskStatus, error?: string): Promise<void>;
  incrementRetry(taskId: string): Promise<void>;
  getPendingTasks(): Promise<PublishTask[]>;
}

export interface TaskWorker {
  run(task: PublishTask): Promise<void>;
}
