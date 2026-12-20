const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'PFTSA API',
    version: '1.0.0',
    description:
      'API for authentication, account information, mortgages, pensions, and app version checks.'
  },
  servers: [{ url: '/', description: 'Current server' }],
  tags: [
    { name: 'Authentication' },
    { name: 'Users' },
    { name: 'Mortgage' },
    { name: 'Pension' },
    { name: 'App' }
  ],
  paths: {
    '/api/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Log in and receive an access token',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } }
        },
        responses: {
          200: { description: 'Login successful; response includes a 24-hour JWT.' },
          400: { description: 'Required fields are missing.' },
          401: { description: 'Invalid credentials.' },
          500: { description: 'Database or server error.' }
        }
      }
    },
    '/api/auth/getUserId': {
      post: {
        tags: ['Authentication'],
        summary: 'Get the user associated with a device',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/DeviceRequest' } } }
        },
        responses: {
          200: { description: 'Matching logged-user records.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/auth/forgot-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Request a password-reset OTP by email',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/UserIdRequest' } } }
        },
        responses: {
          200: { description: 'OTP sent to the registered email address.' },
          400: { description: 'User ID is missing.' },
          404: { description: 'User or registered email was not found.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/auth/verify-otp': {
      post: {
        tags: ['Authentication'],
        summary: 'Verify a password-reset OTP',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/VerifyOtpRequest' } } }
        },
        responses: {
          200: { description: 'OTP verified; response includes a one-hour reset token.' },
          400: { description: 'OTP missing, expired, invalid, or attempts exceeded.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/auth/reset-password': {
      post: {
        tags: ['Authentication'],
        summary: 'Set a new password using the reset token',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ResetPasswordRequest' } } }
        },
        responses: {
          200: { description: 'Password updated.' },
          400: { description: 'Reset token or new password is missing.' },
          500: { description: 'Server error or invalid token.' }
        }
      }
    },
    '/api/auth/contact': {
      post: {
        tags: ['Authentication'],
        summary: 'Send a contact message',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/ContactRequest' } } }
        },
        responses: {
          200: { description: 'Message sent.' },
          400: { description: 'A required field is missing.' },
          500: { description: 'Server or email delivery error.' }
        }
      }
    },
    '/api/mortgage/getMortgage/{userId}': {
      get: {
        tags: ['Mortgage'],
        summary: 'Get mortgages and recent payments for a user',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/UserId' }
        ],
        responses: {
          200: { description: 'Mortgage records and up to three recent payments per mortgage.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or user does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/users/profile': {
      get: {
        tags: ['Users'],
        summary: 'Get the authenticated user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'User profile.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid.' },
          404: { description: 'User not found.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/users/contact-info/{userId}/{relatienr}/{naam}': {
      get: {
        tags: ['Users'],
        summary: 'Get contact details for a user',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'userId', in: 'path', required: true, schema: { type: 'string' }, description: 'User identifier used for activity logging.' },
          { name: 'relatienr', in: 'path', required: true, schema: { type: 'string' }, description: 'Relationship number; must match the authenticated user.' },
          { name: 'naam', in: 'path', required: true, schema: { type: 'string' }, description: 'Account name used to look up the email address.' }
        ],
        responses: {
          200: { description: 'Contact information, including spouse and children.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          404: { description: 'Contact information was not found.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/users/documents/{relatienr}': {
      get: {
        tags: ['Users'],
        summary: 'List a user’s available documents',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/Relatienr' }],
        responses: {
          200: { description: 'Document list and base URL.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server or document service error.' }
        }
      }
    },
    '/api/users/documents/{relatienr}/{filename}': {
      get: {
        tags: ['Users'],
        summary: 'Get the URL for one document',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Relatienr' },
          { name: 'filename', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          200: { description: 'Document URL.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/users/update-contact/{relatienr}/{userId}': {
      put: {
        tags: ['Users'],
        summary: 'Update contact details for a user',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Relatienr' },
          { name: 'userId', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateContactRequest' } } }
        },
        responses: {
          200: { description: 'Contact details updated.' },
          400: { description: 'Email is already assigned to another user.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/pension/basic-info/{relatienr}': {
      get: {
        tags: ['Pension'],
        summary: 'Get pension retirement and enrollment dates',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/Relatienr' }],
        responses: {
          200: { description: 'Retirement date and enrollment date.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/pension/pension-data/{relatienr}': {
      get: {
        tags: ['Pension'],
        summary: 'Get pension estimates and policy data',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/Relatienr' }],
        responses: {
          200: { description: 'Pension records with estimated pension and lump-sum amount.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/pension/payment-details/{relatienr}': {
      get: {
        tags: ['Pension'],
        summary: 'Get payment details for the current and previous year',
        description: 'Use the path variant with a year to request one specific year.',
        security: [{ bearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/Relatienr' }],
        responses: {
          200: { description: 'Payment details grouped by year.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/pension/payment-details/{relatienr}/{year}': {
      get: {
        tags: ['Pension'],
        summary: 'Get payment details for one year',
        security: [{ bearerAuth: [] }],
        parameters: [
          { $ref: '#/components/parameters/Relatienr' },
          { name: 'year', in: 'path', required: true, schema: { type: 'integer', example: 2026 } }
        ],
        responses: {
          200: { description: 'Payment details for the requested year.' },
          401: { description: 'Bearer token is missing.' },
          403: { description: 'Token is invalid or relationship number does not match.' },
          500: { description: 'Server error.' }
        }
      }
    },
    '/api/app/version': {
      get: {
        tags: ['App'],
        summary: 'Get the current mobile-app version requirements',
        responses: {
          200: { description: 'Current version, minimum version, and update message.' },
          500: { description: 'Server error.' }
        }
      }
    }
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Use the JWT returned by POST /api/auth/login.'
      }
    },
    parameters: {
      UserId: {
        name: 'userId',
        in: 'path',
        required: true,
        schema: { type: 'string' },
        description: 'User identifier; must match the authenticated user.'
      },
      Relatienr: {
        name: 'relatienr',
        in: 'path',
        required: true,
        schema: { type: 'string' },
        description: 'Relationship number; must match the authenticated user.'
      }
    },
    schemas: {
      LoginRequest: {
        type: 'object',
        required: ['userId', 'password', 'deviceId'],
        properties: {
          userId: { type: 'string', example: 'user123' },
          password: { type: 'string', format: 'password' },
          deviceId: { type: 'string', example: 'device-id' }
        }
      },
      DeviceRequest: {
        type: 'object',
        required: ['deviceId'],
        properties: { deviceId: { type: 'string', example: 'device-id' } }
      },
      UserIdRequest: {
        type: 'object',
        required: ['userId'],
        properties: { userId: { type: 'string', example: 'user123' } }
      },
      VerifyOtpRequest: {
        type: 'object',
        required: ['userId', 'otp'],
        properties: {
          userId: { type: 'string', example: 'user123' },
          otp: { type: 'string', minLength: 6, maxLength: 6, example: '123456' }
        }
      },
      ResetPasswordRequest: {
        type: 'object',
        required: ['resetToken', 'newPassword'],
        properties: {
          resetToken: { type: 'string', description: 'Token returned by verify-otp.' },
          newPassword: { type: 'string', format: 'password' }
        }
      },
      ContactRequest: {
        type: 'object',
        required: ['contactName', 'contactEmail', 'contactSubject', 'message'],
        properties: {
          contactName: { type: 'string' },
          contactEmail: { type: 'string', format: 'email' },
          contactSubject: { type: 'string' },
          message: { type: 'string' }
        }
      },
      UpdateContactRequest: {
        type: 'object',
        properties: {
          address: { type: 'string', nullable: true },
          houseNumber: { type: 'string', nullable: true },
          houseNumberExt: { type: 'string', nullable: true },
          city: { type: 'string', nullable: true },
          email: { type: 'string', format: 'email', nullable: true },
          phone: { type: 'string', nullable: true },
          cellPhone: { type: 'string', nullable: true }
        }
      }
    }
  }
};

module.exports = openapi;
