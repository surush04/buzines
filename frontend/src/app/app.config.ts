import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeRu from '@angular/common/locales/ru';
import localeTg from '@angular/common/locales/tg';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';

// DatePipe throws for a locale without data; TranslationService.dateLocale() returns these.
registerLocaleData(localeRu, 'ru-RU');
registerLocaleData(localeTg, 'tg-TJ');

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
  ],
};
