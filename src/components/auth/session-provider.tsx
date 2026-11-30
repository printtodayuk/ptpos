'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Operator } from '@/lib/types';
import { getOperators, type OperatorRecord } from '@/lib/server-actions-operators';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface SessionContextType {
    isAuthenticated: boolean;
    operator: Operator | null;
    isAdmin: boolean;
    login: (operator: Operator) => void;
    logout: () => void;
    operators: OperatorRecord[];
    isLoadingOperators: boolean;
    refreshOperators: () => Promise<void>;
}

const SessionContext = createContext<SessionContextType | null>(null);

const SESSION_STORAGE_KEY = 'app-session';

export function SessionProvider({ children }: { children: React.ReactNode }) {
    const [operator, setOperator] = useState<Operator | null>(null);
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [operators, setOperators] = useState<OperatorRecord[]>([]);
    const [isLoadingOperators, setIsLoadingOperators] = useState(true);

    const refreshOperators = useCallback(async () => {
        setIsLoadingOperators(true);
        try {
            const list = await getOperators();
            setOperators(list);
        } catch (error) {
            console.error("Failed to load operators", error);
        } finally {
            setIsLoadingOperators(false);
        }
    }, []);

    // Set up real-time sync for operators list
    useEffect(() => {
        setIsLoadingOperators(true);
        const colRef = collection(db, 'operators');
        const unsubscribe = onSnapshot(colRef, (snapshot) => {
            if (snapshot.empty) {
                // Seeding defaults if database is unhydrated
                getOperators().then(list => {
                    setOperators(list);
                    setIsLoadingOperators(false);
                });
            } else {
                const list = snapshot.docs.map(doc => ({
                    id: doc.id,
                    pin: doc.data().pin || '',
                    isAdmin: doc.id === 'PTITAdmin' ? true : Boolean(doc.data().isAdmin),
                }));
                setOperators(list);
                setIsLoadingOperators(false);
            }
        }, (error) => {
            console.error("Failed to sync operators in real-time", error);
            // Fallback to one-time server-action fetch
            refreshOperators();
        });

        return () => unsubscribe();
    }, [refreshOperators]);

    useEffect(() => {
        try {
            const storedSession = sessionStorage.getItem(SESSION_STORAGE_KEY);
            if (storedSession) {
                const sessionData = JSON.parse(storedSession);
                if (sessionData.operator) {
                    setOperator(sessionData.operator);
                    setIsAuthenticated(true);
                }
            }
        } catch (error) {
            console.error("Failed to parse session from storage", error);
        } finally {
            setIsLoading(false);
        }
    }, []);

    const login = useCallback((selectedOperator: Operator) => {
        const sessionData = { operator: selectedOperator };
        sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionData));
        setOperator(selectedOperator);
        setIsAuthenticated(true);
    }, []);

    const logout = useCallback(() => {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        setOperator(null);
        setIsAuthenticated(false);
    }, []);

    const isAdmin =
        operator === 'PTITAdmin' ||
        Boolean(operators.find((op) => op.id === operator)?.isAdmin);

    if (isLoading) {
        return null;
    }

    return (
        <SessionContext.Provider value={{ 
            isAuthenticated, 
            operator,
            isAdmin,
            login, 
            logout,
            operators,
            isLoadingOperators,
            refreshOperators
        }}>
            {children}
        </SessionContext.Provider>
    );
}

export const useSession = () => {
    const context = useContext(SessionContext);
    if (!context) {
        throw new Error('useSession must be used within a SessionProvider');
    }
    return context;
};
