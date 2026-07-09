import { Scheduler, PublishTask, TaskStatus, TaskWorker } from '../../core/interfaces/scheduler.interface';
import { uuid } from '../../common/uuid';

export class AppScheduler implements Scheduler {
  private tasks: Map<string, PublishTask> = new Map();
  private worker: TaskWorker;
  private concurrencyLimit = 2;
  private activeCount = 0;
  private isPaused = false;
  private schedulerInterval: NodeJS.Timeout | null = null;

  constructor(worker: TaskWorker) {
    this.worker = worker;
    this.startSchedulerLoop();
  }

  async schedule(
    articleId: string,
    accountId: string,
    options?: { scheduledAt?: Date; priority?: number; maxRetries?: number; skipAI?: boolean }
  ): Promise<PublishTask> {
    const task: PublishTask = {
      id: uuid(),
      articleId,
      accountId,
      status: TaskStatus.PENDING,
      priority: options?.priority ?? 0,
      scheduledAt: options?.scheduledAt ?? new Date(),
      retryCount: 0,
      maxRetries: options?.maxRetries ?? 3,
      skipAI: options?.skipAI ?? false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.tasks.set(task.id, task);
    console.log(`Task ${task.id} scheduled for article ${articleId} at ${task.scheduledAt.toISOString()}`);
    
    // Trigger immediate run check
    this.processQueue();
    return task;
  }

  async pauseTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task && (task.status === TaskStatus.PENDING || task.status === TaskStatus.RUNNING)) {
      task.status = TaskStatus.PAUSED;
      task.updatedAt = new Date();
      console.log(`Task ${taskId} paused.`);
    }
  }

  async resumeTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task && task.status === TaskStatus.PAUSED) {
      task.status = TaskStatus.PENDING;
      task.updatedAt = new Date();
      console.log(`Task ${taskId} resumed.`);
      this.processQueue();
    }
  }

  async cancelTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = TaskStatus.CANCELLED;
      task.updatedAt = new Date();
      console.log(`Task ${taskId} cancelled.`);
    }
  }

  async pauseAll(): Promise<void> {
    this.isPaused = true;
    console.log('Scheduler paused. No new tasks will start.');
  }

  async resumeAll(): Promise<void> {
    this.isPaused = false;
    console.log('Scheduler resumed.');
    this.processQueue();
  }

  setConcurrencyLimit(limit: number): void {
    this.concurrencyLimit = limit;
    console.log(`Concurrency limit updated to ${limit}.`);
    this.processQueue();
  }

  getTask(taskId: string): PublishTask | undefined {
    return this.tasks.get(taskId);
  }

  getAllTasks(): PublishTask[] {
    return Array.from(this.tasks.values());
  }

  private startSchedulerLoop() {
    // Run queue check every 5 seconds for scheduled tasks
    this.schedulerInterval = setInterval(() => {
      this.processQueue();
    }, 5000);
  }

  shutdown() {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
    }
  }

  private async processQueue() {
    if (this.isPaused) return;
    if (this.activeCount >= this.concurrencyLimit) return;

    const now = Date.now();
    // Get all runnable tasks sorted by priority (descending) and schedule date (ascending)
    const runnableTasks = Array.from(this.tasks.values())
      .filter((t) => t.status === TaskStatus.PENDING && t.scheduledAt.getTime() <= now)
      .sort((a, b) => {
        if (b.priority !== a.priority) {
          return b.priority - a.priority; // higher priority first
        }
        return a.scheduledAt.getTime() - b.scheduledAt.getTime(); // older schedule first
      });

    for (const task of runnableTasks) {
      if (this.activeCount >= this.concurrencyLimit) break;

      this.activeCount++;
      task.status = TaskStatus.RUNNING;
      task.updatedAt = new Date();

      // Run worker asynchronously
      this.executeTask(task);
    }
  }

  private async executeTask(task: PublishTask) {
    try {
      console.log(`Worker starting task ${task.id} for article ${task.articleId}`);
      await this.worker.run(task);
      
      task.status = TaskStatus.SUCCESS;
      console.log(`Task ${task.id} completed successfully.`);
    } catch (error: any) {
      console.error(`Task ${task.id} failed:`, error.message);
      task.errorMessage = error.message;

      if (task.retryCount < task.maxRetries) {
        task.retryCount++;
        task.status = TaskStatus.PENDING;
        // Exponential backoff for retry delay, e.g. 10s, 40s, 90s...
        const retryDelaySec = Math.pow(task.retryCount, 2) * 10;
        task.scheduledAt = new Date(Date.now() + retryDelaySec * 1000);
        console.log(`Task ${task.id} set for retry #${task.retryCount} in ${retryDelaySec}s.`);
      } else {
        task.status = TaskStatus.FAILED;
        console.log(`Task ${task.id} permanently failed (max retries reached).`);
      }
    } finally {
      task.updatedAt = new Date();
      this.activeCount--;
      // Process next available tasks
      this.processQueue();
    }
  }
}
