'use client';

import { useState, useTransition, useMemo, useEffect } from 'react';
import { format } from 'date-fns';
import { MoreHorizontal, Edit, Trash2, CheckCircle, Circle, Loader2, History, Eye } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Task, TaskStatus } from '@/lib/types';
import { taskStatus } from '@/lib/types';
import { useSession } from '@/components/auth/session-provider';
import { updateTaskStatus } from '@/lib/server-actions-tasks';
import { useToast } from '@/hooks/use-toast';
import { SimplePagination } from '../ui/pagination';


type TasksTableProps = {
    tasks: Task[];
    onEdit: (task: Task) => void;
    onDelete: (task: Task) => void;
    onStatusChange: () => void;
    onViewTask: (task: Task) => void;
};

export function TasksTable({ tasks, onEdit, onDelete, onStatusChange, onViewTask }: TasksTableProps) {
    const { operator } = useSession();
    const { toast } = useToast();
    const [isUpdating, startUpdateTransition] = useTransition();
    const [currentPage, setCurrentPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState(15);

    const totalPages = Math.ceil(tasks.length / rowsPerPage);

    const paginatedTasks = useMemo(() => {
        const startIndex = (currentPage - 1) * rowsPerPage;
        return tasks.slice(startIndex, startIndex + rowsPerPage);
    }, [tasks, currentPage, rowsPerPage]);
    
    useEffect(() => {
        // Reset to first page when the tasks data changes (e.g., due to filtering)
        setCurrentPage(1);
    }, [tasks]);

    const handlePageChange = (page: number) => {
        if (page >= 1 && page <= totalPages) {
            setCurrentPage(page);
        }
    };

    const handleStatusChange = (task: Task, newStatus: TaskStatus) => {
        if (!operator) return;
        startUpdateTransition(async () => {
            const result = await updateTaskStatus(task.id!, newStatus, operator);
            if (result.success) {
                toast({ title: "Success", description: `Task ${task.taskId} moved to ${newStatus}.` });
                onStatusChange();
            } else {
                toast({ variant: 'destructive', title: 'Error', description: result.message });
            }
        });
    };

    const getStatusClass = (status: TaskStatus) => {
        switch (status) {
            case 'To Do': return 'bg-gray-500';
            case 'In Progress': return 'bg-blue-500';
            case 'Done': return 'bg-green-600';
            case 'Cancelled': return 'bg-red-600';
            default: return 'bg-gray-400';
        }
    };
    
    if (tasks.length === 0) {
        return <div className="text-center text-muted-foreground p-10">No tasks match your criteria.</div>;
    }

    return (
        <>
            {/* Mobile Tasks Cards */}
            <div className="md:hidden space-y-3">
                {paginatedTasks.map(task => (
                    <div key={task.id} className="rounded-2xl border bg-card p-4 shadow-sm space-y-3 overflow-hidden">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                            <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <Badge variant="secondary" className="font-mono font-bold">{task.taskId}</Badge>
                                    <span className="text-xs text-muted-foreground">{format(new Date(task.createdAt), 'dd/MM/yy')}</span>
                                </div>
                                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 truncate">{task.type}</p>
                            </div>
                            <Badge className={cn('text-white border-transparent shrink-0', getStatusClass(task.status))}>
                                {task.status}
                            </Badge>
                        </div>

                        <p className="text-sm text-foreground break-words">{task.details}</p>

                        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-2.5 text-xs">
                            <div className="min-w-0">
                                <span className="text-muted-foreground block">Assigned</span>
                                <span className="font-semibold truncate block">{task.createdBy} &rarr; {task.assignedTo}</span>
                            </div>
                            <div className="text-right">
                                <span className="text-muted-foreground block">Due</span>
                                <span className="font-semibold">{task.completionDate ? format(new Date(task.completionDate), 'dd/MM/yy') : 'N/A'}</span>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <Button variant="outline" onClick={() => onViewTask(task)} className="flex-1 min-h-[44px] rounded-xl text-xs font-semibold">
                                <Eye className="mr-1.5 h-4 w-4" /> View / Add Note
                            </Button>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" size="icon" disabled={isUpdating} className="min-h-[44px] min-w-[44px] rounded-xl shrink-0">
                                        {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    <DropdownMenuSub>
                                        <DropdownMenuSubTrigger className="min-h-[40px]">Move to</DropdownMenuSubTrigger>
                                        <DropdownMenuSubContent>
                                            <DropdownMenuRadioGroup value={task.status} onValueChange={(value) => handleStatusChange(task, value as TaskStatus)}>
                                                {taskStatus.map(s => (
                                                    <DropdownMenuRadioItem key={s} value={s} className="min-h-[38px]">
                                                        {s}
                                                    </DropdownMenuRadioItem>
                                                ))}
                                            </DropdownMenuRadioGroup>
                                        </DropdownMenuSubContent>
                                    </DropdownMenuSub>
                                    <DropdownMenuItem onSelect={() => onEdit(task)} className="min-h-[40px]"><Edit className="mr-2 h-4 w-4" />Edit Task</DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onSelect={() => onDelete(task)} className="min-h-[40px] text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                ))}
            </div>

            {/* Desktop Tasks Table */}
            <div className="hidden md:block border rounded-lg">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>ID</TableHead>
                            <TableHead>Created At</TableHead>
                            <TableHead>Created By</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Details</TableHead>
                            <TableHead>Assigned To</TableHead>
                            <TableHead>Due Date</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead><span className="sr-only">Actions</span></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {paginatedTasks.map(task => (
                            <TableRow key={task.id}>
                                <TableCell><Badge variant="secondary">{task.taskId}</Badge></TableCell>
                                <TableCell>{format(new Date(task.createdAt), 'dd/MM/yy')}</TableCell>
                                <TableCell><Badge variant="outline">{task.createdBy}</Badge></TableCell>
                                <TableCell>{task.type}</TableCell>
                                <TableCell className="max-w-xs truncate">{task.details}</TableCell>
                                <TableCell><Badge variant="outline">{task.assignedTo}</Badge></TableCell>
                                <TableCell>{task.completionDate ? format(new Date(task.completionDate), 'dd/MM/yy') : 'N/A'}</TableCell>
                                <TableCell>
                                    <Badge className={cn('text-white border-transparent', getStatusClass(task.status))}>
                                        {task.status}
                                    </Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button variant="ghost" size="icon" disabled={isUpdating}>
                                                {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem onSelect={() => onViewTask(task)}>
                                                <Eye className="mr-2 h-4 w-4" /> View / Add Note
                                            </DropdownMenuItem>
                                            <DropdownMenuSub>
                                                <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
                                                <DropdownMenuSubContent>
                                                    <DropdownMenuRadioGroup value={task.status} onValueChange={(value) => handleStatusChange(task, value as TaskStatus)}>
                                                        {taskStatus.map(s => (
                                                            <DropdownMenuRadioItem key={s} value={s}>
                                                                {s}
                                                            </DropdownMenuRadioItem>
                                                        ))}
                                                    </DropdownMenuRadioGroup>
                                                </DropdownMenuSubContent>
                                            </DropdownMenuSub>
                                            <DropdownMenuItem onSelect={() => onEdit(task)}><Edit className="mr-2 h-4 w-4" />Edit Task</DropdownMenuItem>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem onSelect={() => onDelete(task)} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
            <SimplePagination 
                currentPage={currentPage} 
                totalPages={totalPages} 
                onPageChange={handlePageChange}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={setRowsPerPage}
                className="pt-4"
            />
        </>
    );
}
