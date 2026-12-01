import type { JsonObject } from 'swagger-ui-express';

export const openApiSpec: JsonObject = {
    openapi: '3.0.3',
    info: {
        title: 'EduPulse API',
        version: '1.1.0',
        description: 'Student App (v1.1) & Admin Panel Backend API',
    },
    servers: [{ url: 'http://localhost:5000/api/v1' }],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
            },
        },
    },
    paths: {
        '/public/config': {
            get: {
                tags: ['Public'],
                summary: 'Get safe branding, auth toggles, and module flags',
                responses: { '200': { description: 'OK' } },
            },
        },
        '/auth/password/login': {
            post: {
                tags: ['Student Auth'],
                summary: 'Student password login',
                parameters: [
                    {
                        name: 'X-Device-Id',
                        in: 'header',
                        required: true,
                        schema: { type: 'string', example: '11111111-2222-4333-8444-555555555555' },
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['rollNo', 'password'],
                                properties: {
                                    rollNo: { type: 'string', example: 'EP-2027-001' },
                                    password: { type: 'string', example: 'Student@123' },
                                },
                            },
                        },
                    },
                },
                responses: { '200': { description: 'Session tokens' } },
            },
        },
        '/student/dashboard': {
            get: {
                tags: ['Student'],
                summary: 'Student home dashboard',
                security: [{ bearerAuth: [] }],
                parameters: [
                    {
                        name: 'X-Device-Id',
                        in: 'header',
                        required: false,
                        schema: { type: 'string', example: '11111111-2222-4333-8444-555555555555' },
                    },
                ],
                responses: { '200': { description: 'OK' }, '304': { description: 'Not Modified' } },
            },
        },
        '/admin/auth/login': {
            post: {
                tags: ['Admin Auth'],
                summary: 'Admin login (SUPER_ADMIN / STAFF / FACULTY)',
                requestBody: {
                    required: true,
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                required: ['email', 'password'],
                                properties: {
                                    email: { type: 'string', example: 'admin@edupulse.in' },
                                    password: { type: 'string', example: 'Admin@123' },
                                },
                            },
                        },
                    },
                },
                responses: { '200': { description: 'Admin session tokens' } },
            },
        },
        '/admin/dashboard': {
            get: {
                tags: ['Admin'],
                summary: 'Admin KPIs, fee trends, live batches & dues',
                security: [{ bearerAuth: [] }],
                responses: { '200': { description: 'OK' } },
            },
        },
        '/admin/system/health': {
            get: {
                tags: ['Settings & Health'],
                summary: 'Read-only DB, server & cron health (SUPER_ADMIN)',
                security: [{ bearerAuth: [] }],
                responses: { '200': { description: 'OK' } },
            },
        },
    },
};