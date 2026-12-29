import convict from 'convict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import convictFormatWithValidator from 'convict-format-with-validator'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const fourHoursMs = 14400000
const oneWeekMs = 604800000

const isProduction = process.env.NODE_ENV === 'production'
const isTest = process.env.NODE_ENV === 'test'
const isDevelopment = process.env.NODE_ENV === 'development'

convict.addFormats(convictFormatWithValidator)

export const config = convict({
  serviceVersion: {
    doc: 'The service version, this variable is injected into your docker container in CDP environments',
    format: String,
    nullable: true,
    default: null,
    env: 'SERVICE_VERSION'
  },
  host: {
    doc: 'The IP address to bind',
    format: 'ipaddress',
    default: '0.0.0.0',
    env: 'HOST'
  },
  port: {
    doc: 'The port to bind.',
    format: 'port',
    default: 3000,
    env: 'PORT'
  },
  staticCacheTimeout: {
    doc: 'Static cache timeout in milliseconds',
    format: Number,
    default: oneWeekMs,
    env: 'STATIC_CACHE_TIMEOUT'
  },
  serviceName: {
    doc: "The service's name in logs. Pages show common.serviceName from src/server/locales, in the page's language.",
    format: String,
    default: 'Report packaging data',
    env: 'SERVICE_NAME'
  },
  manageAccountUrl: {
    doc: 'Where the Manage account link goes (header and service navigation)',
    format: String,
    default: 'http://manage-waste-account.defra.gov.uk/',
    env: 'MANAGE_ACCOUNT_URL'
  },
  root: {
    doc: 'Project root',
    format: String,
    default: path.resolve(dirname, '../..')
  },
  assetPath: {
    doc: 'Asset path',
    format: String,
    default: '/public',
    env: 'ASSET_PATH'
  },
  isProduction: {
    doc: 'If this application running in the production environment',
    format: Boolean,
    default: isProduction
  },
  isDevelopment: {
    doc: 'If this application running in the development environment',
    format: Boolean,
    default: isDevelopment
  },
  isTest: {
    doc: 'If this application running in the test environment',
    format: Boolean,
    default: isTest
  },
  log: {
    enabled: {
      doc: 'Is logging enabled',
      format: Boolean,
      default: process.env.NODE_ENV !== 'test',
      env: 'LOG_ENABLED'
    },
    level: {
      doc: 'Logging level',
      format: ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'],
      default: 'info',
      env: 'LOG_LEVEL'
    },
    format: {
      doc: 'Format to output logs in.',
      format: ['ecs', 'pino-pretty'],
      default: isProduction ? 'ecs' : 'pino-pretty',
      env: 'LOG_FORMAT'
    },
    redact: {
      doc: 'Log paths to redact',
      format: Array,
      default: isProduction
        ? ['req.headers.authorization', 'req.headers.cookie', 'res.headers']
        : [],
      env: 'LOG_REDACT'
    }
  },
  httpProxy: {
    doc: 'HTTP Proxy',
    format: String,
    nullable: true,
    default: null,
    env: 'HTTP_PROXY'
  },
  isSecureContextEnabled: {
    doc: 'Enable Secure Context',
    format: Boolean,
    default: isProduction,
    env: 'ENABLE_SECURE_CONTEXT'
  },
  session: {
    cache: {
      engine: {
        doc: 'backend cache is written to',
        format: ['redis', 'memory'],
        default: isProduction ? 'redis' : 'memory',
        env: 'SESSION_CACHE_ENGINE'
      },
      name: {
        doc: 'server side session cache name',
        format: String,
        default: 'session',
        env: 'SESSION_CACHE_NAME'
      },
      ttl: {
        doc: 'server side session cache ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_CACHE_TTL'
      }
    },
    cookie: {
      ttl: {
        doc: 'Session cookie ttl',
        format: Number,
        default: fourHoursMs,
        env: 'SESSION_COOKIE_TTL'
      },
      password: {
        doc: 'session cookie password',
        format: String,
        default: 'the-password-must-be-at-least-32-characters-long',
        env: 'SESSION_COOKIE_PASSWORD',
        sensitive: true
      },
      secure: {
        doc: 'set secure flag on cookie',
        format: Boolean,
        default: isProduction,
        env: 'SESSION_COOKIE_SECURE'
      }
    }
  },
  redis: {
    host: {
      doc: 'Redis cache host',
      format: String,
      default: '127.0.0.1',
      env: 'REDIS_HOST'
    },
    username: {
      doc: 'Redis cache username',
      format: String,
      default: '',
      env: 'REDIS_USERNAME'
    },
    password: {
      doc: 'Redis cache password',
      format: '*',
      default: '',
      sensitive: true,
      env: 'REDIS_PASSWORD'
    },
    keyPrefix: {
      doc: 'Redis cache key prefix name used to isolate the cached results across multiple clients',
      format: String,
      default: 'waste-submit-reg-packaging-fe:',
      env: 'REDIS_KEY_PREFIX'
    },
    useSingleInstanceCache: {
      doc: 'Connect to a single instance of redis instead of a cluster.',
      format: Boolean,
      default: !isProduction,
      env: 'USE_SINGLE_INSTANCE_CACHE'
    },
    useTLS: {
      doc: 'Connect to redis using TLS',
      format: Boolean,
      default: isProduction,
      env: 'REDIS_TLS'
    }
  },
  nunjucks: {
    watch: {
      doc: 'Reload templates when they are changed.',
      format: Boolean,
      default: isDevelopment
    },
    noCache: {
      doc: 'Use a cache and recompile templates each time',
      format: Boolean,
      default: isDevelopment
    }
  },
  // User sign-in with Azure AD B2C. The settings have the same names as waste-obligations-frontend.
  auth: {
    azureAdB2c: {
      instance: {
        doc: 'Azure AD B2C instance (e.g. https://tenant.b2clogin.com)',
        format: String,
        default: '',
        env: 'AZURE_AD_B2C_INSTANCE'
      },
      domain: {
        doc: 'Azure AD B2C domain (e.g. tenant.onmicrosoft.com)',
        format: String,
        default: '',
        env: 'AZURE_AD_B2C_DOMAIN'
      },
      userFlow: {
        doc: 'Azure AD B2C user flow or custom policy (e.g. B2C_1A_EPR_SignUpSignIn)',
        format: String,
        default: '',
        env: 'AZURE_AD_B2C_USER_FLOW'
      },
      clientId: {
        doc: 'Client ID of this frontend’s Azure AD B2C app registration',
        format: String,
        default: '',
        env: 'AZURE_AD_B2C_CLIENT_ID'
      },
      clientSecret: {
        doc: 'Client secret of this frontend’s Azure AD B2C app registration. Set as a CDP secret',
        format: String,
        default: '',
        env: 'AZURE_AD_B2C_CLIENT_SECRET',
        sensitive: true
      },
      cookie: {
        password: {
          doc: 'Password that encrypts the cookie holding the OAuth state during sign-in. At least 32 characters. Set as a CDP secret',
          format: String,
          default: 'the-password-must-be-at-least-32-characters-long',
          env: 'AUTH_COOKIE_PASSWORD',
          sensitive: true
        },
        secure: {
          doc: 'Set the secure flag on the OAuth state cookie, and send B2C an https redirect URI',
          format: Boolean,
          default: isProduction,
          env: 'AUTH_COOKIE_SECURE'
        }
      }
    }
  },
  // Backend API. The local defaults match the backend's Developer client and are not used in
  // production (CDP), where a missing setting must fail loudly rather than fall back to them.
  wasteSubmitRegPackagingApi: {
    baseUrl: {
      doc: 'Waste submit reg packaging API base URL',
      format: String,
      default: isProduction ? '' : 'http://localhost:8085',
      env: 'WASTE_SUBMIT_REG_PACKAGING_API_BASE_URL'
    },
    clientId: {
      doc: 'Client ID this frontend uses to call the waste submit reg packaging API (its Acl:Clients entry)',
      format: String,
      default: isProduction ? '' : 'Developer',
      env: 'WASTE_SUBMIT_REG_PACKAGING_API_CLIENT_ID'
    },
    clientSecret: {
      doc: 'API key (client secret) for the waste submit reg packaging API. Set as a CDP secret',
      format: String,
      default: isProduction ? '' : 'developer-pwd',
      env: 'WASTE_SUBMIT_REG_PACKAGING_API_CLIENT_SECRET',
      sensitive: true
    },
    callbackBaseUrl: {
      doc: 'The URL the CDP uploader calls the waste submit reg packaging API on, when it differs from the base URL. Only when run locally, where the uploader is in Docker and reaches the API by another host name',
      format: String,
      default: '',
      env: 'WASTE_SUBMIT_REG_PACKAGING_API_CALLBACK_BASE_URL'
    }
  },
  // Waste Organisations, which says which organisation the user's reference number belongs to. Until
  // it has that lookup, this is the stub in waste-submit-stubs, which takes no API key. As for the
  // backend API, the local default is not used in production (CDP).
  wasteOrganisationsApi: {
    baseUrl: {
      doc: 'Waste Organisations base URL, for the lookup of an organisation by its reference number',
      format: String,
      default: isProduction ? '' : 'http://localhost:8086/waste-organisations',
      env: 'WASTE_ORGANISATIONS_API_BASE_URL'
    }
  },
  // The CDP uploader, which takes the user's packaging file, scans it and puts it in our S3 bucket.
  // As for the backend API, the local defaults are not used in production (CDP).
  cdpUploader: {
    url: {
      doc: 'CDP uploader base URL',
      format: String,
      default: isProduction ? '' : 'http://localhost:7337',
      env: 'CDP_UPLOADER_URL'
    },
    bucket: {
      doc: "The S3 bucket the CDP uploader puts packaging files in. Its full name, with the environment's prefix and suffix",
      format: String,
      default: isProduction ? '' : 'waste-submit-packaging-files',
      env: 'CDP_UPLOADER_S3_BUCKET'
    }
  },
  backendApiTimeoutMs: {
    doc: 'Timeout in milliseconds for each call to a backend API',
    format: 'nat',
    default: 5000,
    env: 'BACKEND_API_TIMEOUT_MS'
  },
  tracing: {
    header: {
      doc: 'Which header to track',
      format: String,
      default: 'x-cdp-request-id',
      env: 'TRACING_HEADER'
    }
  },
  cookieConsent: {
    name: {
      doc: 'Name of cookie that stores the user consent preference',
      format: String,
      default: `${encodeURIComponent('waste-submit-reg-packaging-fe')}_policy`
    },
    policy: {
      clearInvalid: {
        doc: 'Clear the cookie if it fails validation (e.g. bad JSON)',
        format: Boolean,
        default: true
      },
      encoding: {
        doc: 'Hapi cookie encoding — base64json automatically serialises objects',
        format: String,
        default: 'base64json'
      },
      isSameSite: {
        doc: 'SameSite attribute — Lax allows the cookie on top-level navigations',
        format: String,
        default: 'Lax'
      },
      isSecure: {
        doc: 'Secure flag — only send cookie over HTTPS in production',
        format: Boolean,
        default: isProduction
      },
      path: {
        doc: 'Path attribute — the whole site, so the browser never keeps a second copy for the folder of the page that set it',
        format: String,
        default: '/'
      }
    },
    config: {
      ttl: {
        doc: 'Cookie time-to-live in milliseconds (1 year)',
        format: 'nat',
        default: 1000 * 60 * 60 * 24 * 365
      }
    }
  },
  googleAnalytics: {
    googleTagManagerKey: {
      doc: 'Google Tag Manager container ID (e.g. GTM-XXXXXXXX)',
      format: String,
      default: '',
      env: 'GOOGLE_TAG_MANAGER_KEY'
    }
  }
})

config.validate({ allowed: 'strict' })
