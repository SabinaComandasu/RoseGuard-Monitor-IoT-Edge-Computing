using Google.Apis.Auth;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RoseGuard.API.Data;
using RoseGuard.API.DTOs;
using RoseGuard.API.Models;
using RoseGuard.API.Services;

namespace RoseGuard.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController(AppDbContext db, TokenService tokens, IConfiguration config, IWebHostEnvironment env) : ControllerBase
{
    private const string PlaceholderEmail = "device-owner@roseguard.local";

    // Single-user mode for the edge-node prototype: the web app signs in
    // automatically as the device owner, so there is no login screen.
    // Only available in the Development environment. The owner's identity and
    // default profile come from the "LocalUser" section of the (gitignored)
    // appsettings.Development.json; without it a placeholder account is used.
    [HttpPost("local")]
    public async Task<IActionResult> Local()
    {
        if (!env.IsDevelopment() && !config.GetValue<bool>("Portable")) return NotFound();

        var cfg   = config.GetSection("LocalUser");
        var email = (cfg["Email"] ?? PlaceholderEmail).ToLowerInvariant();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == email)
                ?? await db.Users.FirstOrDefaultAsync(u => u.Email == PlaceholderEmail);  // adopt an earlier placeholder account
        if (user is null)
        {
            user = new User { PasswordHash = string.Empty };   // no password: /login cannot be used
            db.Users.Add(user);
        }

        user.Email     = email;
        user.FirstName = cfg["FirstName"] ?? (user.FirstName is "" ? "RoseGuard" : user.FirstName);
        user.LastName  = cfg["LastName"]  ?? (user.LastName  is "" ? "User"      : user.LastName);

        // Default profile: fills only empty fields, so edits made on the
        // Profile page are kept.
        if (user.DateOfBirth is null && DateOnly.TryParse(cfg["DateOfBirth"], out var dob)) user.DateOfBirth = dob;
        user.Sex                ??= cfg["Sex"];
        user.HeightCm           ??= cfg.GetValue<float?>("HeightCm");
        user.WeightKg           ??= cfg.GetValue<float?>("WeightKg");
        user.TargetWeightKg     ??= cfg.GetValue<float?>("TargetWeightKg");
        user.SleepHours         ??= cfg.GetValue<float?>("SleepHours");
        user.FitnessLevel       ??= cfg["FitnessLevel"];
        user.SmokingStatus      ??= cfg["SmokingStatus"];
        user.AlcoholConsumption ??= cfg["AlcoholConsumption"];

        await db.SaveChangesAsync();
        return Ok(new AuthResponse(tokens.Generate(user), user.Email, user.FirstName, user.LastName));
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterRequest req)
    {
        if (await db.Users.AnyAsync(u => u.Email == req.Email))
            return Conflict(new { message = "Email already in use." });

        var user = new User
        {
            Email        = req.Email.ToLowerInvariant(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password),
            FirstName    = req.FirstName,
            LastName     = req.LastName,
        };

        db.Users.Add(user);
        await db.SaveChangesAsync();

        return Ok(new AuthResponse(tokens.Generate(user), user.Email, user.FirstName, user.LastName));
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest req)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == req.Email.ToLowerInvariant());

        if (user is null || !BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
            return Unauthorized(new { message = "Invalid email or password." });

        return Ok(new AuthResponse(tokens.Generate(user), user.Email, user.FirstName, user.LastName));
    }

    [HttpPost("google")]
    public async Task<IActionResult> Google(GoogleAuthRequest req)
    {
        GoogleJsonWebSignature.Payload payload;
        try
        {
            var settings = new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = [config["Google:ClientId"]!]
            };
            payload = await GoogleJsonWebSignature.ValidateAsync(req.IdToken, settings);
        }
        catch
        {
            return Unauthorized(new { message = "Invalid Google token." });
        }

        var email = payload.Email.ToLowerInvariant();
        var user  = await db.Users.FirstOrDefaultAsync(u => u.Email == email);

        if (user is null)
        {
            user = new User
            {
                Email        = email,
                PasswordHash = string.Empty,
                FirstName    = payload.GivenName ?? payload.Name ?? email,
                LastName     = payload.FamilyName ?? string.Empty,
                AvatarUrl    = payload.Picture,
            };
            db.Users.Add(user);
            await db.SaveChangesAsync();
        }

        return Ok(new AuthResponse(tokens.Generate(user), user.Email, user.FirstName, user.LastName));
    }
}
