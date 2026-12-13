using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using RoseGuard.API.Data;
using RoseGuard.API.Hubs;
using RoseGuard.API.Services;

using System.Text.Json;
using RoseGuard.API;

// The packaged exe can be started from any folder, so anchor it to its own directory.
var isDev = string.Equals(Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT"), "Development", StringComparison.OrdinalIgnoreCase);
var builder = WebApplication.CreateBuilder(isDev
    ? new WebApplicationOptions { Args = args }
    : new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });

var portable = builder.Configuration.GetValue<bool>("Portable");
if (portable) PortableMode.Configure(builder);
if (portable && PortableMode.AlreadyRunning())
{
    if (PortableMode.IsRoseGuardRunning())
    {
        PortableMode.OpenBrowser();      // second double-click: show the running app
        return;
    }
    Console.WriteLine("RoseGuard cannot start: another program is already using port 5032");
    Console.WriteLine("(for example the RoseGuard development backend). Close it, then start RoseGuard.exe again.");
    Console.WriteLine();
    Console.WriteLine("Press any key to close this window.");
    try { Console.ReadKey(true); } catch { }
    return;
}

// ── Database ────────────────────────────────────────────────
builder.Services.AddDbContext<AppDbContext>(opt =>
{
    var cs = builder.Configuration.GetConnectionString("Default");
    if (portable) opt.UseSqlite(cs);
    else          opt.UseNpgsql(cs);
});

// ── JWT Auth ────────────────────────────────────────────────
var jwtKey = builder.Configuration["Jwt:Key"]!;
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer           = true,
            ValidateAudience         = true,
            ValidateLifetime         = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer              = builder.Configuration["Jwt:Issuer"],
            ValidAudience            = builder.Configuration["Jwt:Audience"],
            IssuerSigningKey         = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
        };

        // Allow JWT via SignalR query string
        opt.Events = new JwtBearerEvents
        {
            OnMessageReceived = ctx =>
            {
                var token = ctx.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token) && ctx.Request.Path.StartsWithSegments("/hubs"))
                    ctx.Token = token;
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization();

// ── CORS ────────────────────────────────────────────────────
var origins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>()!;
builder.Services.AddCors(opt => opt.AddDefaultPolicy(p =>
    p.WithOrigins(origins)
     .AllowAnyHeader()
     .AllowAnyMethod()
     .AllowCredentials()));

// ── App services ────────────────────────────────────────────
builder.Services.AddScoped<TokenService>();

// ── Controllers + SignalR + OpenAPI ─────────────────────────
builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
    app.MapOpenApi();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

if (portable)
{
    using (var scope = app.Services.CreateScope())
        scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreated();

    // Runtime settings for the web app (the Groq key comes from settings.json, never from the build).
    app.MapGet("/config.js", (IConfiguration c) => Results.Text(
        "window.ROSEGUARD_CONFIG = " + JsonSerializer.Serialize(new { groqKey = c["GroqKey"] ?? "" }) + ";",
        "application/javascript"));

    app.UseDefaultFiles();
    app.UseStaticFiles();
}

app.MapControllers();
app.MapHub<BiometricHub>("/hubs/biometrics");

if (portable)
{
    app.MapFallbackToFile("index.html");
    PortableMode.StartNodeRed(app);
    app.Lifetime.ApplicationStarted.Register(PortableMode.OpenBrowser);
}

app.Run();
