export type EventHandler<T = any> = (event: T) => void | Promise<void>;

export interface EventBus {
  /**
   * Subscribes to an event type.
   */
  subscribe<T>(eventType: string, handler: EventHandler<T>): void;

  /**
   * Unsubscribes from an event type.
   */
  unsubscribe<T>(eventType: string, handler: EventHandler<T>): void;

  /**
   * Publishes an event to all subscribers.
   */
  publish<T>(eventType: string, eventData: T): Promise<void>;
}
