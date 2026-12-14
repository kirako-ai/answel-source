import {
  type OptionalRestArgsOrSkip,
  type ReactAction,
  type ReactMutation,
  useAction,
  useMutation,
  useQuery,
} from "convex/react";
import {
  makeFunctionReference,
  type FunctionReference,
  type OptionalRestArgs,
} from "convex/server";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { queryKey, useWidgetRealtime, useWidgetTransport } from "./transport";

type WidgetArgs = Record<string, unknown>;

export type WidgetQueryRef<Args extends WidgetArgs, Result> = FunctionReference<
  "query",
  "public",
  Args,
  Result
>;

export type WidgetMutationRef<Args extends WidgetArgs, Result> = FunctionReference<
  "mutation",
  "public",
  Args,
  Result
>;

export type WidgetActionRef<Args extends WidgetArgs, Result> = FunctionReference<
  "action",
  "public",
  Args,
  Result
>;

export function widgetQueryRef<Args extends WidgetArgs, Result>(
  functionName: string
): WidgetQueryRef<Args, Result> {
  return makeFunctionReference<"query", Args, Result>(functionName);
}

export function widgetMutationRef<Args extends WidgetArgs, Result>(
  functionName: string
): WidgetMutationRef<Args, Result> {
  return makeFunctionReference<"mutation", Args, Result>(functionName);
}

export function widgetActionRef<Args extends WidgetArgs, Result>(
  functionName: string
): WidgetActionRef<Args, Result> {
  return makeFunctionReference<"action", Args, Result>(functionName);
}

function toWidgetQueryArgs<Args extends WidgetArgs, Result>(
  args: Args | "skip"
): OptionalRestArgsOrSkip<WidgetQueryRef<Args, Result>> {
  return (args === "skip" ? ["skip"] : [args]) as OptionalRestArgsOrSkip<
    WidgetQueryRef<Args, Result>
  >;
}

function toWidgetCallArgs<Ref extends FunctionReference<"mutation" | "action", "public">>(
  args: WidgetArgs | undefined
): OptionalRestArgs<Ref> {
  return (args === undefined ? [] : [args]) as OptionalRestArgs<Ref>;
}

const noopUnsubscribe = () => {};

/**
 * Inside `WidgetConvexProvider`, a query is a live subscription only while the real-time
 * connection is demanded (see `transport.tsx`); otherwise it is fetched over HTTP and refetched
 * after each write of the visitor. Outside the provider (component tests), it is a plain
 * `useQuery`.
 */
export function useWidgetQuery<Args extends WidgetArgs, Result>(
  queryRef: WidgetQueryRef<Args, Result>,
  args: Args | "skip"
): Result | undefined {
  const transport = useWidgetTransport();
  const realtime = useWidgetRealtime();
  const live = useQuery(
    queryRef,
    ...toWidgetQueryArgs<Args, Result>(transport && !realtime ? "skip" : args)
  );

  const store = transport?.queries;
  const httpArgs = store && args !== "skip" ? args : null;
  const key = httpArgs ? queryKey(queryRef, httpArgs) : null;
  // `args` is a new object on each render: the key decides when it really changed
  const argsRef = useRef(httpArgs);
  argsRef.current = httpArgs;

  const subscribe = useCallback(
    (listener: () => void) =>
      store && key && argsRef.current
        ? store.subscribe(queryRef, argsRef.current, listener)
        : noopUnsubscribe,
    [store, key, queryRef]
  );
  const getSnapshot = useCallback(
    () => (store && key && argsRef.current ? store.read(queryRef, argsRef.current).version : -1),
    [store, key, queryRef]
  );
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (store && key && argsRef.current && !realtime) {
      store.ensure(queryRef, argsRef.current);
    }
  }, [store, key, queryRef, realtime]);

  // Keep the last value for these args while switching between HTTP and the live connection,
  // so that the interface does not fall back to a loading state
  const last = useRef<{ key: string | null; value: Result | undefined }>({
    key: null,
    value: undefined,
  });

  if (!store) {
    return live;
  }

  const entry = key && argsRef.current ? store.read(queryRef, argsRef.current) : null;
  const fetched =
    entry && entry.error === undefined ? (entry.value as Result | undefined) : undefined;
  const value = realtime && live !== undefined ? live : fetched;

  if (value !== undefined) {
    last.current = { key, value };
  }
  return value ?? (last.current.key === key ? last.current.value : undefined);
}

export function useWidgetMutation<Args extends WidgetArgs, Result>(
  mutationRef: WidgetMutationRef<Args, Result>
): ReactMutation<WidgetMutationRef<Args, Result>> {
  const transport = useWidgetTransport();
  const live = useMutation(mutationRef);
  return useMemo(() => {
    if (!transport) {
      return live;
    }
    const mutate = async (args?: Args): Promise<Result> => {
      if (transport.isRealtime()) {
        return await live(...toWidgetCallArgs<WidgetMutationRef<Args, Result>>(args));
      }
      return (await transport.runOverHttp("mutation", mutationRef, args ?? {})) as Result;
    };
    // Optimistic updates need the live client; the widget does not use them
    return Object.assign(mutate, { withOptimisticUpdate: () => live }) as ReactMutation<
      WidgetMutationRef<Args, Result>
    >;
  }, [transport, live, mutationRef]);
}

export function useWidgetAction<Args extends WidgetArgs, Result>(
  actionRef: WidgetActionRef<Args, Result>
): ReactAction<WidgetActionRef<Args, Result>> {
  const transport = useWidgetTransport();
  const live = useAction(actionRef);
  return useMemo(() => {
    if (!transport) {
      return live;
    }
    const act = async (args?: Args): Promise<Result> => {
      if (transport.isRealtime()) {
        return await live(...toWidgetCallArgs<WidgetActionRef<Args, Result>>(args));
      }
      return (await transport.runOverHttp("action", actionRef, args ?? {})) as Result;
    };
    return act as ReactAction<WidgetActionRef<Args, Result>>;
  }, [transport, live, actionRef]);
}
