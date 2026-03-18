export interface TaskDef {
    id: string;
    name: string;
    requiredParams: string[];
    domains?: string[];
    buildPrompt: (params: Record<string, string>) => string;
}

const tasks = new Map<string, TaskDef>();

export function register(task: TaskDef) {
    tasks.set(task.id, task);
}

export function getTask(id: string) {
    return tasks.get(id);
}

export function listTasks() {
    return [...tasks.values()].map((t) => ({
        id: t.id,
        name: t.name,
        requiredParams: t.requiredParams,
    }));
}
