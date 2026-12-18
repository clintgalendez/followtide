/** Body of every non-2xx JSON response from the API. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    /** Present for validation failures: one entry per invalid field. */
    issues?: { path: string; message: string }[];
  };
}
