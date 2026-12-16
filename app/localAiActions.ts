// QNBS-v3 (#1402): the semantic search model is now in the cache; the RAG listener rebuilds the open project's vectors.
import { createAction } from '@reduxjs/toolkit';

export const semanticSearchModelReady = createAction('localAi/semanticSearchModelReady');
